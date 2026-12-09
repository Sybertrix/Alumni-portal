# Customization

- Adjust the CSS variables at the top of `src/styles.css` for light and dark palettes. The Manrope Latin font is self-hosted under the license included in `public/manrope-license.txt`.
- Replace `public/logo.png` and `public/campus.webp` to update the official branding. The existing seal is the left portion of the full official logo. Update the crop sizing in `src/styles.css` if the logo proportions change.
- Update landing-page copy and links in `src/public.tsx`. The current photograph is from the official institute site. The campus caption and page title are maintained in `src/public.tsx` and `index.html`.
- Update profile fields and validation together in a new database migration and the affected screens. Use RLS and explicit column privileges for every new table and exposed mutation.
- Approved accounts can appear in the directory unless they opt out. Existing connections may see hidden profiles. Community content is independent of directory visibility. Blocking removes the existing connection and its messages, and keeps each member's profile and community content from the other through RLS.
- Events store UTC timestamps and display in each member's local timezone. Announcements create notifications for currently approved members. Updates to an announcement do not send a second notification.
- The initial architecture contains no recruitment modules. Future extensions can add their own feature file, navigation entry, and migration without expanding existing table grants.
