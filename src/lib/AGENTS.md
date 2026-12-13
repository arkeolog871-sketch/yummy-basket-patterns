
- Signed-out platform identity reads return only `PUBLIC_IDENTITY_COLUMNS` (the fields legal pages publish); everything else goes through the founder-checked function, so unpublished identity fields never reach anonymous callers.
- A product sync token is valid only while its creator still has authority over the business, and removing a vendor assignment revokes that business's tokens (DB trigger), so a replaced vendor cannot keep changing the catalog.
- A sync token created by a region manager is valid only while that manager still manages the business's own city/district (`manages_region`), because any-region manager status let a reassigned manager keep changing another area's catalog.
- The public media route serves a file only when `media_object_servable` says a current record references it (or it was uploaded in the last 2 hours, for unsaved previews); a new column that stores a media URL must be added to that function, or its images return 404.
- Browser sign-in reports are written to the audit log only for a caller with a verified session, with the account read from the session; signed-out reports write nothing, so audit history cannot be forged anonymously.
