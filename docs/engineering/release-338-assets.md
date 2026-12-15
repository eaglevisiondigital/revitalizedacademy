# Release remediation · locked asset package

This is the historical receipt for `b49db53`. See the [NMI-only correction](release-338-nmi-lock.md) for the current allowlist, changed files and output digest.

**84 of 84 #338 assets were written and verified.** The package includes 54 replacements, 24 byte-identical files and 6 additions relative to the [current locked deploy](https://app.netlify.com/projects/revitalizedacademy/deploys/6b204c30f8c569726acac12c). Three Program Library replacements are counted separately.

## Why 58 paths were absent

The [previous production entry point](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8359afb6a3518ff0c65d0e41e9eb84603cdeb4c4/scripts/build-production-vitality.cjs) passed `productionPaymentRelease: true` to [prepare-office-static.cjs](https://github.com/eaglevisiondigital/revitalizedacademy/blob/8359afb6a3518ff0c65d0e41e9eb84603cdeb4c4/scripts/prepare-office-static.cjs). It iterated `baseline.files.map` on the 496-file `6b12a2469d7be62c85611dff` snapshot. Only `ENROLLMENT_RELEASE_OVERLAYS` and `ENROLLMENT_EDITS` could update existing paths, and only `js/program-package.js` could be added. The old manifest contained 26 of the 84 paths. Of those, only `portal/index.html`, `portal/portal-programs.js` and `portal/portal-people-directory.js` were eligible for even a partial update. The 58 marked **absent** below had no way into that build.

## Corrected rule and verification

The [production builder](../../scripts/build-production-vitality.cjs) now takes the union of the complete verified current snapshot and the [explicit review allowlist](../../config/release-338-public-files.json). The [packager](../../scripts/prepare-release-338.cjs) writes every reviewed file, retains all unrelated static files and verifies the bytes after writing. The [portal reconciliation](../../scripts/release-338-portal.cjs) preserves the locked session checks, audited directory export, lesson editor, staff shortcuts and shell references in eight files. The build rejects changes to the inventory and to those eight inputs.

The read-only Netlify inventory on 2026-12-15 UTC identified `6b204c30f8c569726acac12c` as locked and published. Its 722 entries comprise 719 static files and three internal Edge artifacts. The SHA-256 of the sorted static path, byte count and Netlify SHA-1 tuples is `1a26f1c35bb3ff0562ff2ccf99c9ee59673fe228256614bcaf884b9aef1c1994`. All eight portal inputs matched their Netlify hashes and the recorded SHA-256 values. Two overlay builds produced the same listing. All local scripts, styles and images newly referenced by the packaged HTML resolved in the combined inventory. The existing portal shell also references two unlisted files, `portal/portal-recipe-ingestion.css` and `portal/portal-recipe-ingestion.js`. Those pre-existing references remain outside this change.

## Full static build

Two clean local runs of `scripts/build-production-vitality.cjs` used the complete 719-file snapshot. File sizes and Netlify SHA-1 hashes matched for all 719 inputs. The builder produced **725 files** each time, with 662 unchanged, 57 replaced, 6 added and none removed. The 57 replacements comprise 54 from #338 and 3 for Program Library. All 87 review paths matched the independent overlay build byte for byte. The other 638 files matched the locked originals. No deployment or function bundle is part of this proof.

The following SHA-256 checksums cover each complete tree. Hash compact JSON containing `[relative path, byte count, SHA-256]` rows sorted by relative path. Use UTF-8, lowercase hex digests, slash separators and no final newline.

| Tree | Files | Inventory SHA-256 |
|---|---:|---|
| Locked input | 719 | `2876b19f2edaebf670f8443f500bbe2a5994aeba0297e5a1a6ddce390aafedcf` |
| Local static output | 725 | `1d805feb9c67411252b201d6d8c7eadd2f744eb321e38e0ba7083c8dfc75fe56` |

## Reproduce

Use the JSON array from a read-only Netlify `GET /api/v1/deploys/6b204c30f8c569726acac12c/files` as `files.json`. For a full build, obtain all static inputs at their original relative paths beneath a private `LOCKED_ROOT`. Exclude `.netlify/` internals. The inventory permits reuse of exact local files. For transformed or redirected assets, use authenticated read-only `GET /api/v1/deploys/6b204c30f8c569726acac12c/files/<path>` with the header `Content-Type: application/vnd.bitballoon.v1.raw` and verify the response against the inventory. Keep credentials and raw inputs outside Git. Run the builder in a fresh checkout because it replaces the local `production-dist/` directory.

For a smaller overlay check, only the eight locked files named under `preserve` and the complete `files.json` inventory are needed. Use a fresh output path outside the locked directory. Never publish the overlay alone.

```sh
git diff --name-only dfc9192..8359afb -- assets css health-hope-live.html js member portal
node --test tests/release-338-assets.cjs tests/recipe-meal-types-recovery.cjs
# Complete local static build
RVA_LOCKED_STATIC_DIR="$LOCKED_ROOT" node scripts/build-production-vitality.cjs
# Separate overlay check
node scripts/prepare-release-338.cjs --overlay "$LOCKED_ROOT" files.json "$FRESH_OUTPUT"
```

The overlay command emits JSON and writes an `overlay/` directory alongside `static-recovery-evidence.json`. The old column refers only to path presence in the historical 496-file manifest. The action column compares the verified output with the currently locked deployment.

## PR #338 · 84 of 84

| # | Asset | Old | Action | Bytes | Output SHA-256 |
|---:|---|---|---|---:|---|
| 1 | `assets/fonts/noto-sans/noto-sans-cyrillic-ext-wght-normal.woff2` | absent | retain | 70680 | `82ff72b28e6610f2c62de49d0f295c160a157b2718fa814bb6c512ebfdebb31d` |
| 2 | `assets/fonts/noto-sans/noto-sans-cyrillic-wght-normal.woff2` | absent | retain | 20080 | `6ab64433de6077ca5ad31b05420450ce986a616a4ea47b6ad16f3217055dafc3` |
| 3 | `assets/fonts/noto-sans/noto-sans-devanagari-wght-normal.woff2` | absent | retain | 99236 | `ea6a530b75d93de7dde68b1271c5b67a1af45031810db7cd4883f6620b7b1d3d` |
| 4 | `assets/fonts/noto-sans/noto-sans-greek-ext-wght-normal.woff2` | absent | retain | 10760 | `790b255c10c32e0b10bdcd961abad098c9697b7ffbabc1b09aca0b17af3201fd` |
| 5 | `assets/fonts/noto-sans/noto-sans-greek-wght-normal.woff2` | absent | retain | 21776 | `7f655207c2f6c140c327d6bd263bccc7a11833084f4fb0c51d9a24b7cd753651` |
| 6 | `assets/fonts/noto-sans/noto-sans-latin-ext-wght-normal.woff2` | absent | retain | 167960 | `6d5a79315528df191b9d86f97b0c4272a8b588fcb166773fe6588ac795de0613` |
| 7 | `assets/fonts/noto-sans/noto-sans-latin-wght-normal.woff2` | absent | retain | 35820 | `51ca196f49a33e79e7870ff88ebd2829a3f627a51e7d690986618f0e7ad2b52d` |
| 8 | `assets/fonts/noto-sans/noto-sans-vietnamese-wght-normal.woff2` | absent | retain | 14456 | `791e3f213c155a5b1f4bbe4cbf8e33f321cfb7f46248a5ed11077dc79209a63c` |
| 9 | `assets/fonts/noto-sans/ofl.txt` | absent | retain | 4518 | `54ec7b5a35310ad66f9f3091426f7028484cbf9ae1ab5da30122ee412a3009e1` |
| 10 | `css/dashboard-splash.css` | absent | retain | 1233 | `e381829f003171cf04b3101b3fea3c893bc7ee947bccaf4a84352be90be72377` |
| 11 | `css/health-hope-live.css` | present | update | 21925 | `582d958b29f5b26f21804db90c8356c1861e8af8e75df217d3bce10fc93d2d0f` |
| 12 | `css/review-standard.css` | absent | add | 1882 | `f9ff51dec6edf16e0992d9b64f7e7febdd9e6aa7385fac33717d0fd2276d39e6` |
| 13 | `health-hope-live.html` | present | update | 13552 | `e9c3cfd37137feaa40cbf2d577351f0447fcf7bfbad920c42bf72bbec72000ef` |
| 14 | `js/health-hope-live.js` | present | update | 11403 | `9def8e8710a5c1b7dfdf4940f30a8aef249506036caa2118b1bef1d8008a78e4` |
| 15 | `member/app/client-home.css` | absent | update | 10201 | `63c7fb86ea19778cacefb56dcadfc4599beb6b3296aae597755dbd4ebf01e771` |
| 16 | `member/app/client-shell.js` | absent | update | 7346 | `fc1cb8b607275f5bcd66a97b1cbd14043dbcf0b5c7ff7811d225dcea1665111b` |
| 17 | `member/app/dashboard-view.js` | absent | update | 6546 | `b4fcc98acf32adf2718b39a65e20a151a7c61d006a1daf7069b734ff2ccf0d65` |
| 18 | `member/app/health-mission.css` | absent | retain | 3602 | `ae0e7d7e47b7dcca74c062c6736002e1f0a2c5cc4c9453e4e596c4d2f2b7d2e6` |
| 19 | `member/app/health-mission.js` | absent | update | 8864 | `65f02c13e4c640402f55b17fd8dcf495bdb0a556a2c8146c3b4c9fa4063196e0` |
| 20 | `member/app/home-profile-photo.js` | absent | retain | 10006 | `0415f452610a4fb24e335b42be03889d1b849085ba866a7f1996ee0cc8655ac3` |
| 21 | `member/app/index.html` | absent | update | 9477 | `fba9175f92f6b4d39a993777eae28cd528fc099e5ac0506703f52daff01bb885` |
| 22 | `member/app/member-intake.css` | absent | update | 4150 | `5a5643ad0e20dfc28082be0c73ec479ffcb2436c04128b344042db6d03da23b7` |
| 23 | `member/app/member-intake.js` | absent | update | 15553 | `dcc2b7cc002aabcb8d6c53edf2dc685f91ed529d641616d762d8b9a5e40417a4` |
| 24 | `member/app/member-profile-age.css` | absent | retain | 425 | `87bddeead68951a1fbf65986b879deaeb8674783742f0e89720ba06ece55968c` |
| 25 | `member/events/events.css` | absent | add | 2389 | `41e2b3c82f0dc42454c0fd323a06664f7bf217aeb4f69d235fa44485fc048eb2` |
| 26 | `member/events/events.js` | absent | add | 4085 | `9757fbd9f354cc80f7fa54000d9a9b3b30e542c08b52470300a0289b20b9627d` |
| 27 | `member/events/index.html` | absent | add | 2123 | `04b5f7f93971b2a4e44dcf5046678e5a726ff3b71d0c30611ba04d6fe00de691` |
| 28 | `member/files/client-files.css` | absent | update | 4603 | `77e0e0336b327c5e2088832acc7242baf25e6281df63139a859551257ea7091d` |
| 29 | `member/files/client-files.js` | absent | retain | 7497 | `8b13ae874446733997bee7300cd6cce68f3aaadaec410c4c02a04f5450bfdfc1` |
| 30 | `member/files/files-access.js` | absent | retain | 3212 | `b58768940ab3c3c273b7a98d25c4958d3623f073e6cbaf3520702e14710e449c` |
| 31 | `member/files/index.html` | absent | update | 1696 | `6db4b89e28da1a3298bc78fdda2e15f139351eda162ba80e4ff6225479ccc5a5` |
| 32 | `member/habits/habits.css` | absent | update | 4991 | `125ac6dde5ef97f9bbc5f254517c09e6f2242089430f7410b2c05515904cf8a2` |
| 33 | `member/habits/habits.js` | absent | update | 13223 | `bc4f831f4ecb4dc119f2a7ed504f1bf12926d7334564d9087758cf6ffb11af8a` |
| 34 | `member/habits/index.html` | absent | update | 3508 | `9e5f4d6d8278b85be72c727b98eb273eb4aee9843bdacfd7fdfc91d39d7a6e2f` |
| 35 | `member/intake/index.html` | absent | update | 1122 | `f56af93548936765b0b5cc59325b5992bc200c05c4001a4d7da9c5022933f759` |
| 36 | `member/intake/intake.css` | absent | update | 7844 | `6a7960cf9d96a36969756facf1e33d8041d9bfc3fea05ac2cf159c5ee1c892da` |
| 37 | `member/intake/intake.js` | absent | update | 14124 | `7d40671d8bbb58da4e31741faf7110fae62840fb23fdf4bd35378f9097676424` |
| 38 | `member/intake/questions.js` | absent | update | 20355 | `b43a17366ffbaf4fceaf1977a3db9b302e5f2264b878913305a5f2402c8a1b23` |
| 39 | `member/messages/controls.js` | absent | retain | 12696 | `5a343c64192931cdafae02729ac248586f7a2bfbe5689f095356486f46d36a88` |
| 40 | `member/messages/index.html` | absent | update | 7075 | `370719abd5dcab6fe7566d09f05b5f0df1768c8b7d7484989d2fb238ba2bc75e` |
| 41 | `member/messages/messages.css` | absent | update | 12237 | `2dd385563df2d5daaccc7495344d76afdaf70bdfea0f885643e7781a597a3b94` |
| 42 | `member/messages/messages.js` | absent | update | 24557 | `c17e14f3b9a8c027b7069881659d1a5db505997ba8be94a101a4ec3381e08130` |
| 43 | `member/navigation/member-dock.css` | absent | update | 24329 | `d1684b80b75876fd44aa6b74e993f8119cc75913e4e2346c91b369f554c20b18` |
| 44 | `member/navigation/member-dock.js` | absent | update | 6876 | `d1f0496d14e2819bd901693b5b462e8c6e28fc1009270bc9c6517b32956b1c9e` |
| 45 | `member/nutrition/diary.css` | absent | update | 9105 | `9c62bb66e6b189a10f6a054c83ae18dd6b290e623939db38c8627b8be3af0d12` |
| 46 | `member/nutrition/diary.js` | absent | update | 57807 | `ef11aca22d25cc2a0019d272fc3b7afd81a36919f2282c6a4ebf73d9f23103c5` |
| 47 | `member/nutrition/index.html` | absent | update | 2270 | `ba617dc8809042db9125267c90acc8ce04bc90e59299b508b733b90179041a1a` |
| 48 | `member/nutrition/input-options.css` | absent | retain | 624 | `6b2d951eb131a51f23df957c226125656cf2d98c9fbf38e11d1d7912157ccd19` |
| 49 | `member/nutrition/meal-plans.css` | absent | update | 12247 | `ec5cf537a9cf9936c1c32ecc878b302c9da618daaa30ed6423801e13aba6d972` |
| 50 | `member/nutrition/member-barcode-scanner.js` | absent | retain | 4097 | `d01165e42f332eaea4bfede7b1f9dacd2a7a315f9898d79fd36220dd55c8dd5f` |
| 51 | `member/nutrition/nutrition.js` | absent | update | 5013 | `2faf7383e0a05fed456dff5e389dcb0234786d9c4182a1872b7b0d5a0276c1bd` |
| 52 | `member/nutrition/summary/index.html` | absent | update | 2264 | `1afee61d0ee59861b5414728b4d79b5d801cb90897b3a25d2609371948ef946f` |
| 53 | `member/profile-photo/profile-photo.js` | absent | retain | 5479 | `ebed445b798518ebbed49151ab6a1746f3df37423fcfc188269697008f82ebe4` |
| 54 | `member/recipe-photography.js` | absent | retain | 2699 | `964d24595a8e562c31f7d7c976ce6b52bf1687568e4afa8f81c58f8cf4505f03` |
| 55 | `member/roadmap/client-roadmap.css` | absent | retain | 4502 | `8add46ee188500edb46f443d6322867e3574d5e7f8c89c23d5e3273b317d7ace` |
| 56 | `member/roadmap/client-roadmap.js` | absent | retain | 6992 | `c2f74a34331ad3b8c86b5466cf07ec90a04d2c7dbbaa1ddf118e30c7ff5cddb2` |
| 57 | `member/roadmap/index.html` | absent | update | 1940 | `484d8f6a0771bf18d621a2337ade724cebafb15d14c95f3562c0523caf85f1b6` |
| 58 | `member/roadmap/route.js` | absent | retain | 3045 | `cc629021d8de89b7308517411a43a9d08f8579c7679a7b67d550ec851791e71e` |
| 59 | `member/share-graphics/health-hope-live-real-photo.png` | absent | retain | 813509 | `54facd2eba5b1c7c56a0285eef8e0c5f25b0ff7bac7cd436a3748586b5dc4336` |
| 60 | `portal/affiliate-office/live-office.mjs` | present | update | 28065 | `cc6f1cd81650c690817e5c10f7472585e25c27ee884e11b6f50c31408c26a83d` |
| 61 | `portal/affiliate-office/office.css` | present | update | 26552 | `f654fb0d124ab72492ad9629ee3b589f7a2b5ecca880baf89439c498f3286030` |
| 62 | `portal/affiliate-office/referral-qr.mjs` | absent | add | 35848 | `e0cd54cf4cda3fcdedc15d9304a2b66056664a67ee0f895b6594af31feb0be62` |
| 63 | `portal/health-hope-live.css` | present | update | 9618 | `35743f5fd5a05132a552d3a64215a0162e2a378ef9775b6f4fcb5af4c0970e96` |
| 64 | `portal/health-hope-live.html` | present | update | 23573 | `d72a09804be229b5f25188e041864e65656474e336dd66b82403166bcb71a3d4` |
| 65 | `portal/health-hope-live.js` | present | update | 49275 | `470bbf7e7688e6fb746397387ed8008dc30256795da860cf8f9446cbeedb585d` |
| 66 | `portal/index.html` | present | update | 217570 | `1aaaaf51ac13c1acebfd328135ac10fb864431d663caf5bc4f2a33700f046cdb` |
| 67 | `portal/portal-action-center.js` | present | update | 35766 | `605680e68ce806bcc2c014e98d754559b23ededc0bea540a71e20f11992ff92a` |
| 68 | `portal/portal-coach-capacity.js` | present | update | 14704 | `ac32c7fdba0d8add4803f7ee3dafcbc919f8c90e9ceb0ae72f4e616fb5691e13` |
| 69 | `portal/portal-coaching.js` | present | update | 41857 | `5b757b9af14d5f4ca8cb8a6b22222191b9a2eea8084a330695120f90db32af2f` |
| 70 | `portal/portal-documents.css` | present | update | 2752 | `9e0584422590cc749c34eb90269ba696a127d7861750480fa40fe1613ad89738` |
| 71 | `portal/portal-documents.js` | present | update | 14605 | `1120540bd15d11f2895b70b0f765692c6ffdecf2d9db6972c66c9fde06deaec9` |
| 72 | `portal/portal-executive.css` | present | update | 7465 | `f1c27d44d93b6577fdb042b842c17bd29077cbc5c52918290fa0534c62b21e27` |
| 73 | `portal/portal-executive.js` | present | update | 15121 | `dd42eabfe4741d148aa729e47f9aefa0822bca2ad94e516e4ef3b0a6718b8eb9` |
| 74 | `portal/portal-member-messaging.css` | present | update | 6403 | `b565e6a82b58353aa9928305ceb78109c9382e4c76e6179cc2a3aa8de1efd741` |
| 75 | `portal/portal-member-messaging.js` | present | update | 18014 | `bdaf8187b54a68ae7b7300cf4ad36f4fcbf866c6fecf89fffd6fc357369c4f8b` |
| 76 | `portal/portal-people-directory.js` | present | update | 37380 | `fd5f175e535bc613fa8c0c143287da9688027137c120914bae63ee38b5371176` |
| 77 | `portal/portal-programs.css` | present | update | 36024 | `2257222a782c1fc26009e411419eb208b75d90c591834437945d7ef59e86e8b0` |
| 78 | `portal/portal-programs.js` | present | update | 119148 | `beed72d76361e8eb7dfb83fbf1ad234057a917bf68079e725cc6cee2e6465dd2` |
| 79 | `portal/portal-starting-score.js` | absent | add | 3180 | `5b53c83be5093727c187d447183cc8c35355308b866c9b1c0cab3aee4de6cb84` |
| 80 | `portal/portal-team-calendar.css` | present | update | 7769 | `72fc024f3225aaedcd59b35f932b9d8283590cbeea26fde6c0aab998063ca6f4` |
| 81 | `portal/portal-team-calendar.js` | present | update | 29149 | `2753f192f872d1f1f997c1e20eb7e138c326dede40ddd1ebc2ad2f520c10251b` |
| 82 | `portal/portal-wellness.css` | present | update | 10642 | `aef119c2d2dbdca05262ce770f32949056f394aee7b5ebca1fc7fc7172558dee` |
| 83 | `portal/portal-work-desk.css` | present | update | 6520 | `a4bd0633015262ab2b3a38fcaa3d07108412ff19bd8a250dae003afc99862f12` |
| 84 | `portal/portal-work-desk.js` | present | update | 15986 | `fb223a45af14d1bb4ba3005e5247399b6f34c4631a9b280e1229836234b93864` |

## Program Library · 3 of 3 additional files

| # | Asset | Old | Action | Bytes | Output SHA-256 |
|---:|---|---|---|---:|---|
| 1 | `member/program-library/client-program-library.css` | absent | update | 5288 | `d31132c66df19310769ee62f5816c6111333552f6bc36bc040f66bbde56c314c` |
| 2 | `member/program-library/index.html` | absent | update | 3395 | `e2d610df5f74690db3cbaea1db35128dca0adccd191010f604940c0f25d71c5e` |
| 3 | `member/program-library/route.js` | absent | update | 11350 | `74823ac03ee0087025922a71ab07a5be3ab7427c6af18ec0b75b24c6f0b9e361` |
