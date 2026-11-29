# ReVitalized Academy app screen map

This preparation packet inventories the member shell at [3f4b112](https://github.com/eaglevisiondigital/revitalizedacademy/commit/3f4b112e5). The member app uses one entry point at `/member/`. Sidebar controls select screen IDs in the shell. The labels below match the implemented sidebar order.

| Screen | Shell ID | Main surfaces | Navigation entitlement | Preview acceptance to run |
| --- | --- | --- | --- | --- |
| Dashboard | `home` | Health overview, attention, today, up next, calendar, program and membership | Signed-in member shell | Summary and calendar load, and each enabled shortcut reaches the matching screen. |
| Coaching | `coaching` | Coaching hub, session requests and history, assignments, coaching conversation | Individual surfaces use coaching access | Verify private, group-only and unentitled member states. |
| Community | `community` | Community feed and encouragement | `community_enabled` | Compare eligible community view with sidebar visibility for an unentitled member. |
| Courses | `courses` | Learning progress, courses, resources, lesson player | `courses_enabled` | Open an assigned course, save progress and reopen the same lesson. |
| Meal Plans | `meal-plans` | Nutrition diary and meal plan | `nutrition_enabled` | Check an assigned synthetic meal plan, diary date changes and the nutrition-only view. |
| Recipes | `recipes` | Approved recipe library | `nutrition_enabled` | Open an approved recipe and check visibility of staff-only drafts. |
| Workouts | `workouts` | Fitness plan and assignments | `fitness_enabled` | Check the fitness-only view and an assigned workout. |
| Progress | `progress` | Progress overview, trends, photos, goals, habits, challenges and biometrics | Individual surfaces use feature and access gates | Verify available history and empty states with optional features off. |
| ReFuel Store | `refuel` | ReFuel program access | `refuel_enabled` | Verify eligible state without activating payments. |
| Ambassador Center | `ambassador` | Member referrals, impact and rewards | `ambassador_center_enabled` | Check eligible referral history using a synthetic account. |
| AI Coach | `ai-coach` | Ask ReVitalized | `ask_revitalized_enabled` | Check the allowed workflow and its disabled-navigation state. |
| Family Hub | `family` | Household profiles, requests and calendar | `family_hub_enabled` | Confirm authorized household entries and calendar privacy. |
| Notifications | `notifications` | Notification inbox and notification settings | Surface and preference gates | Check inbox and preference visibility under the enabled configuration. |

The Dashboard and Family Hub share the calendar panel. Meal Plans and Workouts share a layout container and show their own cards. CSS controls navigation visibility, while authenticated data sources and policies enforce access. The member-facing Ambassador Center and the Advocate Office are separate surfaces.

## Preview test matrix

- Use a synthetic entitled member and a synthetic restricted member. Capture the preview SHA and test at widths of 390 and 1440 pixels.
- Walk all 13 controls for the entitled member and compare each selected screen against the matrix. Verify keyboard navigation and empty, loading and error states where applicable.
- Test restricted navigation and independently confirm backend authorization for synthetic accounts. Test account switching for state isolation.
- Reuse `tests/member-deferred-modules.cjs`, `tests/member-state-isolation.cjs`, `tests/calendar-vnext.cjs` and `tests/course-integration.cjs` as regression inputs.

Sources are `member/index.html` for sidebar order and `member/member110.js` for `MEMBER_SCREENS` and `applyMemberAccess`.
