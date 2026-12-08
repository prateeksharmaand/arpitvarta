// Anonymous mode: a user who switches it on is shown to professionals (and in
// public places such as reviews, community and live chat) as "Anonymous XXXX"
// with no photo. XXXX comes from the user id, so a professional can still tell
// repeat clients apart without learning who they are. Admin views are unchanged.

/** SQL expression for the name professionals see, for a users-table alias. */
const clientNameSql = (u = 'u') =>
  `(CASE WHEN ${u}.anonymous_mode THEN 'Anonymous ' || UPPER(SUBSTRING(${u}.id::text, 1, 4)) ELSE ${u}.name END)`;

/** SQL expression for the photo professionals see (none when anonymous). */
const clientAvatarSql = (u = 'u') => `(CASE WHEN ${u}.anonymous_mode THEN NULL ELSE ${u}.avatar_url END)`;

/** The same alias for a user row already loaded in JS ({ id, name, anonymous_mode }). */
const clientName = (user) => (user?.anonymous_mode
  ? `Anonymous ${String(user.id).slice(0, 4).toUpperCase()}`
  : user?.name);

module.exports = { clientNameSql, clientAvatarSql, clientName };
