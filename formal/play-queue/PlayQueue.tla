---------------------------- MODULE PlayQueue ----------------------------
(***************************************************************************)
(* The play queue lives in three places: React state in                    *)
(* src/controllers/player.tsx (queue, list, index), the native expo-audio  *)
(* playlist, and the saved copy in SQLite (src/models/queue.ts). Each      *)
(* handler below is one synchronous JavaScript call, so it is one step.    *)
(* Status events, playlist fill frames, queued database writes and the     *)
(* end of a track are separate steps that can land between handlers.       *)
(* Indexes are 0-based, as in the code.                                    *)
(***************************************************************************)
EXTENDS Integers, Sequences, FiniteSets

CONSTANTS Songs, MaxEvents, FillBatch, Races

NULL == -1
None == <<0, "none">>

VARIABLES
  queue, list, idx, statusIdx, shuffle, loading, skipFrom, lastNext,
  native, ncur, stat,
  fill, writes,
  dbOrder, dbList, dbCur, dbShuffle,
  dirty, seen, nextId, events, harm

vars == <<queue, list, idx, statusIdx, shuffle, loading, skipFrom, lastNext,
          native, ncur, stat, fill, writes, dbOrder, dbList, dbCur, dbShuffle,
          dirty, seen, nextId, events, harm>>

app == <<queue, list, idx, statusIdx, shuffle, loading, skipFrom, lastNext>>
db == <<dbOrder, dbList, dbCur, dbShuffle>>

Min(a, b) == IF a < b THEN a ELSE b
Max(a, b) == IF a > b THEN a ELSE b
Song(item) == item[2]
At(s, i) == IF 0 <= i /\ i < Len(s) THEN s[i + 1] ELSE None
IndexOf(s, x) == IF \E i \in 1..Len(s) : s[i] = x
                 THEN (CHOOSE i \in 1..Len(s) : s[i] = x /\ \A j \in 1..(i - 1) : s[j] # x) - 1
                 ELSE -1
FirstIndex(s, P(_)) == IF \E i \in 0..(Len(s) - 1) : P(i)
                       THEN CHOOSE i \in 0..(Len(s) - 1) : P(i) /\ \A j \in 0..(i - 1) : ~P(j)
                       ELSE -1
RemoveAt(s, i) == SubSeq(s, 1, i) \o SubSeq(s, i + 2, Len(s))
InsertAt(s, i, x) == SubSeq(s, 1, i) \o <<x>> \o SubSeq(s, i + 1, Len(s))
Without(s, x) == SelectSeq(s, LAMBDA y : y # x)
Reverse(s) == [i \in 1..Len(s) |-> s[Len(s) - i + 1]]
Perms(s) == {[i \in 1..Len(s) |-> s[p[i]]] :
               p \in {f \in [1..Len(s) -> 1..Len(s)] : \A a, b \in 1..Len(s) : a # b => f[a] # f[b]}}
SeqsOf(S) == UNION {{[i \in 1..Cardinality(T) |-> f[i]] :
                       f \in {g \in [1..Cardinality(T) -> T] : \A a, b \in 1..Cardinality(T) : a # b => g[a] # g[b]}} :
                     T \in SUBSET S \ {{}}}

(* expo-audio playlist, with Media3's rules for where the current track goes. *)
N(n, c) == [n |-> n, c |-> c]
NAdd(p, x) == N(Append(p.n, x), IF p.n = <<>> THEN 0 ELSE p.c)
NInsert(p, x, i) == N(InsertAt(p.n, i, x), IF p.n # <<>> /\ i <= p.c THEN p.c + 1 ELSE p.c)
NRemove(p, i) ==
  IF i < 0 \/ i >= Len(p.n) THEN p
  ELSE LET m == RemoveAt(p.n, i)
       IN N(m, IF i < p.c THEN p.c - 1 ELSE IF p.c >= Len(m) THEN Max(Len(m) - 1, 0) ELSE p.c)
NStep(p, step) ==
  CASE step.k = "add" -> NAdd(p, step.x)
    [] step.k = "ins0" -> NInsert(p, step.x, 0)
    [] step.k = "rm" -> NRemove(p, step.i)
RECURSIVE NSteps(_, _)
NSteps(p, steps) == IF steps = <<>> THEN p ELSE NSteps(NStep(p, Head(steps)), Tail(steps))
Hits(p, step) == step.k = "rm" /\ step.i = p.c /\ p.n # <<>>
RECURSIVE AnyHit(_, _)
AnyHit(p, steps) == IF steps = <<>> THEN FALSE
                    ELSE Hits(p, Head(steps)) \/ AnyHit(NStep(p, Head(steps)), Tail(steps))
Now == N(native, ncur)

(* queueAround in player.tsx *)
QueueAround(order, at) ==
  LET after == SubSeq(order, at + 2, Len(order))
      before == Reverse(SubSeq(order, 1, at))
      k == Max(Len(after), Len(before))
      pair(j) == (IF j <= Len(after) THEN <<[k |-> "add", x |-> after[j], i |-> 0]>> ELSE <<>>)
                 \o (IF j <= Len(before) THEN <<[k |-> "ins0", x |-> before[j], i |-> 0]>> ELSE <<>>)
      RECURSIVE build(_)
      build(j) == IF j > k THEN <<>> ELSE pair(j) \o build(j + 1)
  IN build(1)

Removals(count, keep) ==
  LET RECURSIVE build(_)
      build(i) == IF i < 0 THEN <<>>
                  ELSE (IF i = keep THEN <<>> ELSE <<[k |-> "rm", x |-> None, i |-> i]>>) \o build(i - 1)
  IN build(count - 1)

Fresh(songs) == [i \in 1..Len(songs) |-> <<nextId + i - 1, songs[i]>>]
Event == events' = events + 1 /\ dirty' = TRUE
(* With Races FALSE, React always reads the native playlist's latest status,
   and no track ends while the playlist is still filling. *)
Status == IF Races THEN stat ELSE [cur |-> ncur, count |-> Len(native)]
StatusCurrent == Status = [cur |-> ncur, count |-> Len(native)]
Ready == ~dirty /\ events < MaxEvents
CanEdit == Ready /\ queue # <<>> /\ ~loading /\ skipFrom = NULL

Init ==
  /\ queue = <<>> /\ list = <<>> /\ idx = 0 /\ statusIdx = 0 /\ shuffle = FALSE
  /\ loading = FALSE /\ skipFrom = NULL /\ lastNext = None
  /\ native = <<>> /\ ncur = 0 /\ stat = [cur |-> 0, count |-> 0]
  /\ fill = <<>> /\ writes = <<>>
  /\ dbOrder = <<>> /\ dbList = <<>> /\ dbCur = None /\ dbShuffle = FALSE
  /\ dirty = FALSE /\ seen = [idx |-> 0, cur |-> None, loading |-> FALSE]
  /\ nextId = 1 /\ events = 0 /\ harm = FALSE

Play ==
  /\ Ready
  /\ \E songNames \in SeqsOf(Songs), start \in 0..(Cardinality(Songs) - 1) :
       LET songs == Fresh(songNames)
           first == At(songs, start)
           others == Without(songs, first)
       IN /\ start < Len(songs)
          /\ \E rest \in (IF shuffle THEN Perms(others) ELSE {others}) :
               LET order == IF shuffle THEN <<first>> \o rest ELSE songs
                   at == IF shuffle THEN 0 ELSE start
                   steps == QueueAround(order, at)
               IN /\ queue' = order /\ list' = songs /\ idx' = at /\ lastNext' = None
                  /\ native' = <<first>> /\ ncur' = 0
                  /\ fill' = steps /\ loading' = (steps # <<>>) /\ skipFrom' = NULL
                  /\ writes' = Append(writes, [k |-> "save", order |-> order, list |-> songs, at |-> at, sh |-> shuffle])
                  /\ nextId' = nextId + Len(songs)
  /\ Event
  /\ UNCHANGED <<statusIdx, shuffle, stat, db, seen, harm>>

SetShuffle ==
  /\ Ready /\ queue # <<>>
  /\ LET on == ~shuffle
         playing == At(queue, idx)
         others == Without(list, playing)
     IN \E rest \in (IF on THEN Perms(others) ELSE {others}) :
          LET order == IF on THEN <<playing>> \o rest ELSE list
              at == IF on THEN 0 ELSE IndexOf(list, playing)
              steps == Removals(Len(native), ncur) \o QueueAround(order, at)
          IN /\ shuffle' = on /\ lastNext' = None
             /\ queue' = order /\ idx' = at
             /\ fill' = steps /\ loading' = (steps # <<>>) /\ skipFrom' = NULL
             /\ writes' = Append(writes, [k |-> "save", order |-> order, list |-> list, at |-> at, sh |-> on])
  /\ Event
  /\ UNCHANGED <<list, statusIdx, native, ncur, stat, db, seen, nextId, harm>>

PlayNext ==
  /\ CanEdit
  /\ \E s \in Songs :
       LET current == At(queue, idx)
           upcoming == FirstIndex(queue, LAMBDA i : i > idx /\ Song(queue[i + 1]) = s)
           earlier == FirstIndex(queue, LAMBDA i : i < idx /\ Song(queue[i + 1]) = s)
           from == IF upcoming >= 0 THEN upcoming ELSE earlier
           item == IF from >= 0 THEN At(queue, from) ELSE <<nextId, s>>
           lastAt == IF lastNext # None THEN IndexOf(queue, lastNext) ELSE -1
           anchor0 == IF lastAt > idx THEN At(queue, lastAt) ELSE current
           anchor == IF anchor0 = item THEN At(queue, from - 1) ELSE anchor0
           rest == IF from >= 0 THEN RemoveAt(queue, from) ELSE queue
           to == IndexOf(rest, anchor) + 1
           order == InsertAt(rest, to, item)
           others == Without(list, item)
           listTo == IF ~shuffle THEN to ELSE IF from >= 0 THEN IndexOf(list, item) ELSE IndexOf(others, anchor) + 1
           nextList == IF ~shuffle THEN order ELSE IF from >= 0 THEN list ELSE InsertAt(others, listTo, item)
           removed == IF from >= 0 THEN NRemove(Now, from) ELSE Now
           after == NInsert(removed, item, to)
       IN /\ native' = after.n /\ ncur' = after.c
          /\ harm' = (harm \/ (from >= 0 /\ from = ncur))
          /\ lastNext' = item /\ list' = nextList /\ queue' = order /\ idx' = IndexOf(order, current)
          /\ writes' = Append(writes, IF from >= 0 THEN [k |-> "move", from |-> from, to |-> to]
                                      ELSE [k |-> "insert", x |-> item, to |-> to, listTo |-> listTo])
          /\ nextId' = IF from >= 0 THEN nextId ELSE nextId + 1
  /\ Event
  /\ UNCHANGED <<statusIdx, shuffle, loading, skipFrom, stat, fill, db, seen>>

AddToQueue ==
  /\ CanEdit
  /\ \E s \in Songs :
       LET item == <<nextId, s>>
       IN /\ ~\E i \in 0..(Len(queue) - 1) : i > idx /\ Song(queue[i + 1]) = s
          /\ native' = Append(native, item)
          /\ queue' = Append(queue, item) /\ list' = Append(list, item)
          /\ writes' = Append(writes, [k |-> "insert", x |-> item, to |-> Len(queue), listTo |-> Len(list)])
          /\ nextId' = nextId + 1
  /\ Event
  /\ UNCHANGED <<idx, statusIdx, shuffle, loading, skipFrom, lastNext, ncur, stat, fill, db, seen, harm>>

RemoveFromQueue ==
  /\ CanEdit
  /\ \E at \in (idx + 1)..(Len(queue) - 1) :
       LET item == At(queue, at)
           after == NRemove(Now, at)
       IN /\ lastNext' = IF lastNext = item THEN (IF at - 1 > idx THEN At(queue, at - 1) ELSE None) ELSE lastNext
          /\ native' = after.n /\ ncur' = after.c
          /\ harm' = (harm \/ at = ncur)
          /\ queue' = RemoveAt(queue, at) /\ list' = Without(list, item)
          /\ writes' = Append(writes, [k |-> "remove", at |-> at])
  /\ Event
  /\ UNCHANGED <<idx, statusIdx, shuffle, loading, skipFrom, stat, fill, db, seen, nextId>>

MoveInQueue ==
  /\ CanEdit
  /\ \E from, to \in (idx + 1)..(Len(queue) - 1) :
       LET item == At(queue, from)
           order == InsertAt(RemoveAt(queue, from), to, item)
           after == NInsert(NRemove(Now, from), item, to)
       IN /\ from # to
          /\ lastNext' = None
          /\ native' = after.n /\ ncur' = after.c
          /\ harm' = (harm \/ from = ncur)
          /\ queue' = order /\ list' = IF shuffle THEN list ELSE order
          /\ writes' = Append(writes, [k |-> "move", from |-> from, to |-> to])
  /\ Event
  /\ UNCHANGED <<idx, statusIdx, shuffle, loading, skipFrom, stat, fill, db, seen, nextId>>

Skip ==
  /\ CanEdit
  /\ \E step \in {1, -1} :
       LET at == Status.cur
           moves == Status.count > 1 /\ (IF step = 1 THEN at < Status.count - 1 ELSE at > 0)
       IN /\ skipFrom' = IF moves THEN at ELSE skipFrom
          /\ ncur' = IF step = 1 THEN (IF ncur < Len(native) - 1 THEN ncur + 1 ELSE ncur)
                     ELSE (IF ncur > 0 THEN ncur - 1 ELSE ncur)
  /\ Event
  /\ UNCHANGED <<queue, list, idx, statusIdx, shuffle, loading, lastNext, native, stat, fill, writes, db, seen, nextId, harm>>

JumpTo ==
  /\ CanEdit
  /\ \E at \in 0..(Len(queue) - 1) :
       /\ at # idx
       /\ skipFrom' = Status.cur
       /\ ncur' = IF at < Len(native) THEN at ELSE ncur
  /\ Event
  /\ UNCHANGED <<queue, list, idx, statusIdx, shuffle, loading, lastNext, native, stat, fill, writes, db, seen, nextId, harm>>

TrackEnds ==
  /\ Ready /\ (Races \/ fill = <<>>)
  /\ ncur < Len(native) - 1
  /\ ncur' = ncur + 1
  /\ Event
  /\ UNCHANGED <<app, native, stat, fill, writes, db, seen, nextId, harm>>

DeliverStatus ==
  /\ Races /\ ~dirty
  /\ ~StatusCurrent
  /\ stat' = [cur |-> ncur, count |-> Len(native)]
  /\ dirty' = TRUE
  /\ UNCHANGED <<app, native, ncur, fill, writes, db, seen, nextId, events, harm>>

(* fillInFrames: one frame runs FillBatch steps; the last frame clears loading. *)
Frame ==
  /\ ~dirty /\ fill # <<>>
  /\ LET n == Min(FillBatch, Len(fill))
         batch == SubSeq(fill, 1, n)
         after == NSteps(Now, batch)
     IN /\ native' = after.n /\ ncur' = after.c
        /\ harm' = (harm \/ AnyHit(Now, batch))
        /\ fill' = SubSeq(fill, n + 1, Len(fill))
        /\ loading' = (fill' # <<>>)
  /\ dirty' = TRUE
  /\ UNCHANGED <<queue, list, idx, statusIdx, shuffle, skipFrom, lastNext, stat, writes, db, seen, nextId, events>>

(* The render-phase index sync and the saveQueuePlace effect in usePlayerState. *)
Render ==
  /\ dirty
  /\ LET clearSkip == skipFrom # NULL /\ Status.cur # skipFrom
         sync == Status.cur # statusIdx /\ Status.count = Len(queue)
         i == IF sync THEN Status.cur ELSE idx
         cur == At(queue, i)
         place == ~loading /\ cur # None /\ (i # seen.idx \/ cur # seen.cur \/ loading # seen.loading)
     IN /\ skipFrom' = IF clearSkip THEN NULL ELSE skipFrom
        /\ statusIdx' = IF sync THEN Status.cur ELSE statusIdx
        /\ idx' = i
        /\ writes' = IF place THEN Append(writes, [k |-> "place", at |-> i]) ELSE writes
        /\ seen' = [idx |-> i, cur |-> cur, loading |-> loading]
  /\ dirty' = FALSE
  /\ UNCHANGED <<queue, list, shuffle, loading, lastNext, native, ncur, stat, fill, dbOrder, dbList, dbCur, dbShuffle, nextId, events, harm>>

(* One queued write from the serial `save` chain, as SQLite applies it. *)
ApplyWrite ==
  /\ writes # <<>>
  /\ LET w == Head(writes)
     IN CASE w.k = "save" ->
               /\ dbOrder' = w.order /\ dbList' = w.list /\ dbCur' = At(w.order, w.at) /\ dbShuffle' = w.sh
          [] w.k = "insert" ->
               /\ dbOrder' = InsertAt(dbOrder, Min(w.to, Len(dbOrder)), w.x)
               /\ dbList' = InsertAt(dbList, Min(w.listTo, Len(dbList)), w.x)
               /\ UNCHANGED <<dbCur, dbShuffle>>
          [] w.k = "move" ->
               LET x == At(dbOrder, w.from)
                   ok == x # None /\ w.to < Len(dbOrder)
               IN /\ dbOrder' = IF ok THEN InsertAt(RemoveAt(dbOrder, w.from), w.to, x) ELSE dbOrder
                  /\ dbList' = IF ok /\ ~dbShuffle THEN InsertAt(Without(dbList, x), w.to, x) ELSE dbList
                  /\ UNCHANGED <<dbCur, dbShuffle>>
          [] w.k = "remove" ->
               LET x == At(dbOrder, w.at)
               IN /\ dbOrder' = Without(dbOrder, x) /\ dbList' = Without(dbList, x)
                  /\ dbCur' = IF dbCur = x THEN None ELSE dbCur
                  /\ UNCHANGED dbShuffle
          [] w.k = "place" ->
               /\ dbCur' = At(dbOrder, w.at)
               /\ UNCHANGED <<dbOrder, dbList, dbShuffle>>
  /\ writes' = Tail(writes)
  /\ UNCHANGED <<app, native, ncur, stat, fill, dirty, seen, nextId, events, harm>>

Next ==
  \/ Play \/ SetShuffle \/ PlayNext \/ AddToQueue \/ RemoveFromQueue \/ MoveInQueue
  \/ Skip \/ JumpTo \/ TrackEnds
  \/ DeliverStatus \/ Frame \/ Render \/ ApplyWrite

Spec == Init /\ [][Next]_vars

Settled == ~dirty /\ fill = <<>> /\ writes = <<>> /\ StatusCurrent

(* Once everything has landed, the phone plays, shows and saves the same queue. *)
CopiesAgree ==
  Settled =>
    /\ native = queue
    /\ ncur = idx
    /\ dbOrder = queue
    /\ dbList = list
    /\ (queue # <<>> => dbCur = At(queue, idx))

(* No queue edit removes the track the phone is playing at that moment. *)
PlayingTrackKept == ~harm
=============================================================================
