# CL-27 course content import

Open **Staff Portal → Content Library → Courses → Import Course Draft** with an active staff account that has `learning.manage`. Select the course package and choose **Import Draft**. The receipt counts new modules, lessons and resources. Use **Build Course** to confirm the module and lesson order and publish the reviewed lessons. Publish the course from the Courses list, then use the existing **Program Access** or contact-level course assignment workflow. Clients with an eligible enrollment open **Courses** in the member workspace.

The import executes as the signed-in staff caller with the existing course authoring policies. It creates a draft course or adds new draft modules and lessons to a matching course. An exact module retry returns zero new rows. A changed module with a conflicting key or order rolls back the full import. Additions leave existing lessons, enrollments and progress intact. Imported packages stay private until the existing publication and assignment steps.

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
2. Publish the lesson and course, then assign the course to the synthetic member using the existing staff assignment workflow.
3. Sign in separately through `/member/`, open Courses and verify the Welcome heading, section order and closing paragraph in the player. Record desktop and mobile evidence with account data redacted.
