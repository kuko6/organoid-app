Steps are the numbered sections of the new-project wizard and the settings dialog.

**Markup:** `<ol class="og-steps">` of `<button class="og-step">` with an `og-step-num`; `current` (with `aria-current="step"`) and `done` (number becomes ✓).

- Steps can be visited in any order once reached; done steps stay clickable, steps not reached yet are disabled. In the settings dialog every step is reachable and none is marked done.
- The wizard's footer says what the current step adds up to on the left ("12 images · 3 patients") and names the next step on its button ("Next: Channels").
- Name steps with nouns the user knows: Files, Samples, Channels, Measurement, Project.
