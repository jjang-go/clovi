# Third-Party Notices

This file identifies third-party material included in, or intentionally
integrated by, clovi. It does not license clovi itself. Except for the
third-party material identified below, the project remains `UNLICENSED`.

## Karpathy-Inspired Claude Code Guidelines

The behavioral-guidelines portion of `CLAUDE.md` is reproduced from
[andrej-karpathy-skills](https://github.com/multica-ai/andrej-karpathy-skills).

- Material used: the upstream `CLAUDE.md` behavioral guidelines
- Upstream revision verified:
  [`2c606141936f1eeef17fa3043a72095b4765b9c2`](https://github.com/multica-ai/andrej-karpathy-skills/tree/2c606141936f1eeef17fa3043a72095b4765b9c2)
- Upstream author attribution: Jiayuan Zhang (`forrestchang`)
- License declared by upstream: MIT
  ([README](https://github.com/multica-ai/andrej-karpathy-skills/blob/2c606141936f1eeef17fa3043a72095b4765b9c2/README.md#license),
  [plugin manifest](https://github.com/multica-ai/andrej-karpathy-skills/blob/2c606141936f1eeef17fa3043a72095b4765b9c2/.claude-plugin/plugin.json))

The upstream repository declares the MIT license in its README and plugin
manifest, but does not currently publish a standalone `LICENSE` file or an
explicit copyright line. The copyright attribution below is based on the
repository history for the reproduced `CLAUDE.md` content.

```text
MIT License

Copyright (c) 2026 Jiayuan Zhang

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## ECC (`ecc-universal` / ECC plugin)

clovi registers and enables ECC as an external plugin and invokes the
`ecc-universal` installer for the ECC rules layer. ECC source files are not
vendored into this repository.

- Project: [ECC](https://github.com/affaan-m/ECC)
- Upstream revision verified:
  [`ed387446052dfbc6b52de149406b70efa65edc59`](https://github.com/affaan-m/ECC/tree/ed387446052dfbc6b52de149406b70efa65edc59)
- License: [MIT](https://github.com/affaan-m/ECC/blob/ed387446052dfbc6b52de149406b70efa65edc59/LICENSE)

The following notice is reproduced from the upstream ECC license:

```text
MIT License

Copyright (c) 2026 Affaan Mustafa

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Components fetched separately for demos

The demo definitions reference third-party container images and installers,
including OpenTelemetry Collector, Prometheus, Loki, Grafana, Ubuntu, and
Claude Code. Those artifacts are fetched directly from their distributors and
are not included in this source repository. Their respective license and
distribution terms apply. If a prebuilt demo image is redistributed, the
notices shipped with every artifact in that image must also be preserved.
