# Round 11 GitHub head verification

The initial check used the full SHA from each owning handoff and exact `git ls-remote origin` results for the branch and pull head. The accompanying round report records the current R11-8 commit, branch readback and pull-ref readback because the commit SHA depends on the contents of this file.

## Round 11 handoffs

| Handoff | Draft PR | Branch | Reported SHA | Advertised branch SHA | Advertised pull SHA | Result |
| --- | --- | --- | --- | --- | --- | --- |
| R11-1 | [#148](https://github.com/eaglevisiondigital/revitalizedacademy/pull/148) | `rva-round11-r11-1` | `30b2c2050b164a5d11137068d534240862fc0cc3` | `30b2c2050b164a5d11137068d534240862fc0cc3` | `30b2c2050b164a5d11137068d534240862fc0cc3` | Match |
| R11-2 | [#149](https://github.com/eaglevisiondigital/revitalizedacademy/pull/149) | `rva-round11-r11-2` | `d6a380dbfa123f75d56504c16f303d6e3724277b` | `d6a380dbfa123f75d56504c16f303d6e3724277b` | `d6a380dbfa123f75d56504c16f303d6e3724277b` | Match |
| R11-3 | [#147](https://github.com/eaglevisiondigital/revitalizedacademy/pull/147) | `rva-round11-r11-3` | `629901f7e45bff754c7bd606c59395e6e737f2e2` | `629901f7e45bff754c7bd606c59395e6e737f2e2` | `629901f7e45bff754c7bd606c59395e6e737f2e2` | Match |
| R11-4 | [#150](https://github.com/eaglevisiondigital/revitalizedacademy/pull/150) | `rva-round11-r11-4` | `fcaaf84a214768d543b74a805cac57ad6a8160c3` | `fcaaf84a214768d543b74a805cac57ad6a8160c3` | `fcaaf84a214768d543b74a805cac57ad6a8160c3` | Match |
| R11-5 | [#151](https://github.com/eaglevisiondigital/revitalizedacademy/pull/151) | `rva-round11-r11-5` | `2ae632f37f7aaba8a88b1a150942b2e5cc5fb234` | `2ae632f37f7aaba8a88b1a150942b2e5cc5fb234` | `2ae632f37f7aaba8a88b1a150942b2e5cc5fb234` | Match |
| R11-6 | [#153](https://github.com/eaglevisiondigital/revitalizedacademy/pull/153) | `rva-round11-r11-6` | `b56236b58747798bda4cd6aa36051e9378f350af` | `b56236b58747798bda4cd6aa36051e9378f350af` | `b56236b58747798bda4cd6aa36051e9378f350af` | Match |
| R11-7 | [#152](https://github.com/eaglevisiondigital/revitalizedacademy/pull/152) | `rva-round11-r11-7` | `b4cbb85c066e2973eb2ea9fcd8fefbaca1b366f5` | `b4cbb85c066e2973eb2ea9fcd8fefbaca1b366f5` | `b4cbb85c066e2973eb2ea9fcd8fefbaca1b366f5` | Match |
| R11-8 | [Branch](https://github.com/eaglevisiondigital/revitalizedacademy/tree/rva-round11-r11-8) | `rva-round11-r11-8` | Round report | Round report | Round report | Post-push verification |

## Follow-up head verification

The Founder commission moved R11-2 to `6f09bef082b9e311f3ce7c862b319842e78b6c11`. The reported head matched both `refs/heads/rva-round11-r11-2` and `refs/pull/149/head`. [R11-2 execution record](https://github.com/eaglevisiondigital/revitalizedacademy/blob/6f09bef082b9e311f3ce7c862b319842e78b6c11/docs/health-hope-live/R11-2-FOUNDER-RESTORATION-COMMISSION-EXECUTION.md)

## Hosted retry head verification

The post-save check matched all eight open draft PR metadata records to their advertised GitHub branch and pull heads before the consolidation update. R11-1, R11-4 and R11-7 still match the opening table. R11-2 still matches the Founder commission follow-up above. The three retry commits matched as follows.

| Handoff | Draft PR | Reported SHA | Advertised branch SHA | Advertised pull SHA | Result |
| --- | --- | --- | --- | --- | --- |
| R11-3 | [#147](https://github.com/eaglevisiondigital/revitalizedacademy/pull/147) | `89e2ebdd7402132b6b62faf84f950f391e7a1eec` | `89e2ebdd7402132b6b62faf84f950f391e7a1eec` | `89e2ebdd7402132b6b62faf84f950f391e7a1eec` | Match |
| R11-5 | [#151](https://github.com/eaglevisiondigital/revitalizedacademy/pull/151) | `dc4696c11b09464846106fa6bae8650d81d84fa1` | `dc4696c11b09464846106fa6bae8650d81d84fa1` | `dc4696c11b09464846106fa6bae8650d81d84fa1` | Match |
| R11-6 | [#153](https://github.com/eaglevisiondigital/revitalizedacademy/pull/153) | `e756ddfdece1c353fd24e27d78556a1773b830e1` | `e756ddfdece1c353fd24e27d78556a1773b830e1` | `e756ddfdece1c353fd24e27d78556a1773b830e1` | Match |

R11-8’s prior branch and draft #154 resolved to `56d75bda9ad5cdb1dfd7cd8d25e32e72a221edae` before the retry consolidation. The accompanying rerun report supplies the new R11-8 commit and its independent post-push readback.

## Round 10 bases

The comparison claims are from [R11-1 evidence (draft #148)](https://github.com/eaglevisiondigital/revitalizedacademy/blob/30b2c2050b164a5d11137068d534240862fc0cc3/docs/RVA_ROUND11_R11-1_ESTABLISHMENT.md). The branch and pull head agreed at all eight full SHA values.

| Handoff | Draft PR | Branch | Established SHA | Advertised branch SHA | Advertised pull SHA | Result |
| --- | --- | --- | --- | --- | --- | --- |
| R10-1 | [#139](https://github.com/eaglevisiondigital/revitalizedacademy/pull/139) | `rva-round10-r10-1` | `9918de75bdb0f6d00aff3e18a0c33d86953a664d` | `9918de75bdb0f6d00aff3e18a0c33d86953a664d` | `9918de75bdb0f6d00aff3e18a0c33d86953a664d` | Match |
| R10-2 | [#141](https://github.com/eaglevisiondigital/revitalizedacademy/pull/141) | `codex/rva-founder-roadmap-restoration` | `ce2c40e9cb822ae8d9b3cd19d5e9754394054bf7` | `ce2c40e9cb822ae8d9b3cd19d5e9754394054bf7` | `ce2c40e9cb822ae8d9b3cd19d5e9754394054bf7` | Match |
| R10-3 | [#140](https://github.com/eaglevisiondigital/revitalizedacademy/pull/140) | `rva-round10-r10-3` | `ac9f17d16f44825211547bce44a2658c06c275b3` | `ac9f17d16f44825211547bce44a2658c06c275b3` | `ac9f17d16f44825211547bce44a2658c06c275b3` | Match |
| R10-4 | [#143](https://github.com/eaglevisiondigital/revitalizedacademy/pull/143) | `rva-round10-r10-4` | `a2e282e0df181e9f207d69049810eced88c2c7c3` | `a2e282e0df181e9f207d69049810eced88c2c7c3` | `a2e282e0df181e9f207d69049810eced88c2c7c3` | Match |
| R10-5 | [#142](https://github.com/eaglevisiondigital/revitalizedacademy/pull/142) | `rva-round10-r10-5` | `7d6ab3d2cc7992b14a67a51aca4d960c484e8936` | `7d6ab3d2cc7992b14a67a51aca4d960c484e8936` | `7d6ab3d2cc7992b14a67a51aca4d960c484e8936` | Match |
| R10-6 | [#144](https://github.com/eaglevisiondigital/revitalizedacademy/pull/144) | `rva-round10-r10-6` | `20e27ed1a10ec47efefe48f9a7e1c52cd0717f61` | `20e27ed1a10ec47efefe48f9a7e1c52cd0717f61` | `20e27ed1a10ec47efefe48f9a7e1c52cd0717f61` | Match |
| R10-7 | [#145](https://github.com/eaglevisiondigital/revitalizedacademy/pull/145) | `codex/rva-round10-r10-7` | `2a0af8b62621f6d545376ae88bfd72742e4baac7` | `2a0af8b62621f6d545376ae88bfd72742e4baac7` | `2a0af8b62621f6d545376ae88bfd72742e4baac7` | Match |
| R10-8 | [#146](https://github.com/eaglevisiondigital/revitalizedacademy/pull/146) | `rva-round10-r10-8` | `8e5e498056621ba0508f29a9d5ff4444aac9b12e` | `8e5e498056621ba0508f29a9d5ff4444aac9b12e` | `8e5e498056621ba0508f29a9d5ff4444aac9b12e` | Match |

The independent main readback was `79debed92925b920f9052d9c522a796bbf929223`.
