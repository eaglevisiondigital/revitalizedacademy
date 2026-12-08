# CL-27 course content import

Open **Staff Portal → Content Library → Courses → Import Course Draft** with an active staff account that has `learning.manage`. Select one standalone course package and choose **Import Draft**. The receipt counts new modules, lessons and resources and shows the account tag for that course. Review the order in **Build Course** before publication. To grant access, add the course's account tag in **People → Tags**. Clients with the matching tag and active client access can open **Courses** in the member workspace.

The import executes as the signed-in staff caller with the existing course authoring policies. It creates one draft course or adds new draft modules to the same standalone course key. A conflicting key or order rolls back the full import. An exact module retry returns zero new rows. A course created in the editor or by import receives its own `course:<course-key>` tag. The Courses list shows the tag, and Program Access only offers legacy courses. Existing courses and enrollments retain their historical access. Removing a standalone course tag removes access immediately. Restoring the tag restores access with existing progress intact.

## Package shape

Use UTF-8 JSON, up to 2 MiB. The importer accepts the course draft output format documented in the [Holistic Clarity source transport](https://github.com/eaglevisiondigital/revitalizedacademy/blob/49ef1ab6f38e74040ae675f46fa40e59c78326a4/docs/HOLISTIC_CLARITY_R8_TRANSPORT_AND_POPULATION.md). Orders must be unique within a course or module. Questions and resource lists are optional. Use HTTPS for recording and resource links, and a YouTube URL for in-player video.

```json
{
  "course_key": "example-course",
  "title": "Example course",
  "modules": [
    {
      "module_key": "welcome",
      "title": "Welcome",
      "module_order": 1,
      "lessons": [
        {
          "lesson_key": "welcome",
          "title": "Getting started",
          "lesson_order": 1,
          "content_html": "<p>Welcome to the course.</p>",
          "metadata": {
            "questions": [{ "id": "first-step", "prompt": "What is your first step?" }]
          },
          "resources": [{ "title": "Guide", "url": "https://example.invalid/guide.pdf" }]
        }
      ]
    }
  ]
}
```

## Holistic Clarity source

The starting package contains the written **Welcome To Holistic Clarity** lesson from the three-page original and places it as the first lesson of a Welcome module for the import. Basecamp record `10454238794` matches the previously verified PDF SHA-256 `a95081bde6af4cbd4bd008fee0ff5c5f876368ef8b7dc8a80e5aeb43d6e6f761`. The package preserves the extracted language and heading order and joins print line breaks into readable paragraphs. The original PDF and prepared JSON are private source material. The activity uses the verified Welcome export while the remaining placement and resource map is pending. [Original Welcome PDF record](https://app.basecamp.com/6255808/buckets/48467554/uploads/10454238794) · [Course source vault](https://app.basecamp.com/6255808/buckets/48467554/vaults/10448837989)

## Hosted acceptance

The build for Draft PR #294 requires the exact Netlify Deploy Preview context, a matching commit receipt at `/cl-27-course-content-preview-build.json`, and the designated isolated Supabase project with synthetic payments. Use the immutable preview URL that matches the receipt. Check that the course import migration is present and use an authorized synthetic staff account and eligible synthetic member.

1. Sign in through `/portal/`, open Content Library → Courses and import the verified Welcome package. Capture the receipt and confirm the course and lesson are drafts.
2. After publication is authorized, publish the lesson and course. In **People → Tags**, add `course:holistic-clarity` to the synthetic member. Verify a second eligible member without that tag receives no course access.
3. Sign in separately through `/member/`, open Courses and verify the Welcome heading, section order and closing paragraph. Remove the course tag and verify the course and lesson are denied in the same session. Record desktop and mobile evidence with account data redacted.
