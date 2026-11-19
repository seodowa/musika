# WCAG 2.2 – Text Alternatives (Guideline 1.1)

Source: https://www.w3.org/TR/WCAG22/#text-alternatives (W3C Recommendation, 12 Dec 2024)
Understanding doc: https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html

Follow these rules for all UI code you write or modify in this project. Treat a violation as a bug.

## The rule (SC 1.1.1 Non-text Content, Level A)

Every piece of non-text content shown to the user must have a text alternative that serves the same purpose, apart from the exceptions listed below. Non-text content includes images, icons, SVGs, charts, canvas, audio, video, and image-based buttons.

## Exceptions and what each one requires

| Case | Requirement |
|---|---|
| Controls / input | Must have an accessible **name** that describes its purpose (see also SC 4.1.2 Name, Role, Value). |
| Time-based media (audio/video) | Text alternative must at least identify what the media is. Captions and transcripts fall under Guideline 1.2. |
| Tests | If presenting the test as text would invalidate it, a description of what it is is enough. |
| Sensory experience (music, art) | A description of what it is is enough. |
| CAPTCHA | Explain its purpose, and provide alternative CAPTCHA forms that use other senses (for example, visual plus audio). |
| Decoration / formatting / invisible | Must be implemented so assistive tech ignores it. |

## Implementation rules (React / Next.js / Svelte / HTML)

### Images
- An informative `<img>` or `next/image` needs `alt` that states the **meaning or function**, not the look.
  - Bad: `alt="image"`, `alt="photo.png"`, `alt="logo"`
  - Good: `alt="Karsayo home"` on a logo that links home, `alt="Toyota Vios, white, 2022"`
- Don't start alt text with "Image of…" or "Picture of…".
- A decorative image gets `alt=""`, an empty attribute. Never leave `alt` out entirely.
- An image inside a link or button: the alt text describes the **destination or action**.
- A complex image (chart, diagram, map): give it a short `alt`, plus a longer text equivalent nearby (summary, data table, or `aria-describedby`).
- An image of text: the alt text repeats that text.

### SVG / icons
- A decorative inline SVG gets `aria-hidden="true"` and `focusable="false"`.
- A meaningful standalone SVG gets `role="img"` and an `aria-label`, or a `<title>` referenced by `aria-labelledby`.
- Icon libraries (lucide, heroicons, etc.): mark icons `aria-hidden` when there's visible text next to them.

### Buttons and links with no visible text
- An icon-only button needs an accessible name:
  ```tsx
  <button aria-label="Close dialog"><X aria-hidden="true" /></button>
  ```
  Alternatively, use visually hidden text such as `<span className="sr-only">Close dialog</span>`.
- The name says what the control **does** ("Delete booking", "Open menu"), not what the icon looks like ("Trash", "Hamburger").
- `<input type="image">` needs `alt`.

### Form inputs
- Every input has a programmatically associated label: `<label htmlFor>`, a wrapping `<label>`, `aria-label`, or `aria-labelledby`.
- Placeholder text does not count as a label.

### Media
- `<video>` and `<audio>` need at least an identifying label or description. Add captions or transcripts when possible (Guideline 1.2).

### Canvas / charts / maps
- Give `<canvas>` a text fallback, or `role="img"` with an `aria-label`, and provide the underlying data as text or a table.

### CSS background images
- Use them only for decoration. If the image carries meaning, use a real `<img>` with alt, or add visually hidden text.

### CAPTCHA
- Label its purpose, and make sure a non-visual alternative such as audio is offered.

## Review checklist

- [ ] Every `<img>` / `<Image>` has an `alt` attribute, either meaningful or `""`
- [ ] No alt text is a filename, "image", or a redundant "picture of"
- [ ] Decorative SVGs and icons are `aria-hidden="true"`
- [ ] Every icon-only button or link has an accessible name
- [ ] Every form control has an associated label
- [ ] Charts, graphs, and maps have a text or data equivalent
- [ ] Meaningful content is never conveyed only through a CSS background image
- [ ] Media has at least an identifying text alternative

## Testing

- Lint: enable `eslint-plugin-jsx-a11y` (rules `alt-text`, `control-has-associated-label`, `anchor-has-content`).
- Automated: run axe-core, for example with `@axe-core/playwright`:
  ```ts
  import AxeBuilder from '@axe-core/playwright';
  const results = await new AxeBuilder({ page }).withTags(['wcag2a']).analyze();
  expect(results.violations).toEqual([]);
  ```
- Manual: check names in the browser's accessibility tree, or with a screen reader (NVDA or VoiceOver).
