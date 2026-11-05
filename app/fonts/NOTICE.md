# Vendored web fonts

Both files are the `latin` subset of the upstream variable font, as served by
Google Fonts, and are loaded with `next/font/local` in `app/layout.tsx`.

| File                                 | Family         | Source                                           | License                     |
| ------------------------------------ | -------------- | ------------------------------------------------ | --------------------------- |
| `inter-latin-variable.woff2`         | Inter          | fonts.gstatic.com/s/inter/v20 (latin subset)     | SIL Open Font License 1.1   |
| `jetbrains-mono-latin-variable.woff2`| JetBrains Mono | fonts.gstatic.com/s/jetbrainsmono/v24 (latin)    | SIL Open Font License 1.1   |

The OFL permits redistribution of the font files; see the upstream projects
(github.com/rsms/inter and github.com/JetBrains/JetBrainsMono) for the full
license text and copyright notices.

Why vendored rather than `next/font/google`: the build runs on a host without
outbound access to Google Fonts, and `next/font/google` fetches the files at
build time. The rendered output is equivalent — in both cases the fonts are
served from this origin under `/_next/static/media/`.
