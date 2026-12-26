# December 26 platform finish

This change uses DT’s description of the December 21 references. The existing headings, images, cards and controls provide the places to apply the website colors and typography. The only HTML edits load the stylesheet. Neither the approved marks nor the Advocate portrait changes.

| Surface | Existing sections | Finish |
| --- | --- | --- |
| Member Home | Greeting, profile, score, daily shortcuts, mission and journey | Cream field, a dark green serif greeting with the member’s name in gold italic, white cards, forest streak and level panels, gold photo and progress pills. The score ring keeps its data and colors. |
| Owner | Operations Dashboard, metrics, Quick Actions and follow-up | Serif heading, gold eyebrow and italic operating picture heading, white metrics, forest action panel and gold controls. Quick Actions wraps within a 320px screen. |
| Coach | Coaching, Work Desk, contact and progress dialogs | Cream field, green serif title, gold uppercase labels, an italic Work Desk heading, white panel, cream counters and gold refresh action. The dialogs use palette and type only. |
| Advocate Office | Dashboard, quick actions, follow-up tasks and contacts | Green serif heading and gold eyebrow on white, gold and forest pills, white panels, italic follow-up heading. The mobile switcher has room beside the Office label. |
| Other member tools | Existing program, course, workout, nutrition, activity, progress and communication screens | The shared member stylesheet supplies card and header colors and serif heading type. Existing dark fields, charts, layout and navigation remain in place. |

The darker gold for type on light surfaces differs from the brighter gold for dark panels. When a heading contains plain text, the italic accent uses an existing section heading without adding spans or splitting the text.

## Verification

With Playwright Core and Chromium available, run `RVA_FINISH_PROOF=/tmp/rva-finish node --test tests/platform-finish-browser.cjs`. Set `RVA_CHROMIUM_EXECUTABLE` for a different Chromium path. The script serves synthetic fixtures entirely from local files. At 320, 390, 768, 1024 and 1440 pixels it captures the styled page, removes only the new stylesheet, captures the same page again and restores the sheet at its original position. It checks control labels, destinations, approved images, copy, heading styles and horizontal clipping. The screenshots and result counts are local regression evidence.

For hosted acceptance, verify the immutable preview and TEST project first. Use a separate approved test identity for each role. Visit Member Home, the coach’s Work Desk, the owner’s Operations Dashboard and the Advocate Office dashboard after normal sign-in. Confirm the expected role, capture each surface at desktop and phone width and check that the visible content and navigation remain intact. Store screenshots and the tested revision in the private evidence folder. Do not save credentials, sessions or personal data with the report.
