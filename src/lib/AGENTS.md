
- Signed-out platform identity reads return only `PUBLIC_IDENTITY_COLUMNS` (the fields legal pages publish); everything else goes through the founder-checked function, so unpublished identity fields never reach anonymous callers.
- A product sync token is valid only while its creator still has authority over the business, and removing a vendor assignment revokes that business's tokens (DB trigger), so a replaced vendor cannot keep changing the catalog.
