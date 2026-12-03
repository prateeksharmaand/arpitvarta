// The professional area lives on the same domain as the CounselA website, so
// these are plain site paths. Signing in happens in the website's login window.
export const SITE_HOME = '/'
export const SITE_LOGIN = '/?login=professional'

/** Leave the professional area for the website's login (Professional tab open). */
export function goToLogin() {
  window.location.replace(SITE_LOGIN)
}
