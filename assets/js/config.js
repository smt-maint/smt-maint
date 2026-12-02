/* FOL Maintenance — settings you change when you set the app up.
 *
 * webAppUrl: paste the Google Apps Script "Web app URL" here (it ends with /exec).
 *            Leave it empty until the Google Sheet backend is deployed (README step 3).
 *            This URL is not a password. Anyone who has it can use the app's save actions,
 *            so read README › "Security and access" before publishing.
 */
window.FOL_CONFIG = {
  webAppUrl: 'https://script.google.com/macros/s/AKfycbzl3tXO-pyfNT-dyJxGHuK0VtVeNoR-kAEZYH12hUHIL-IgpLA5_LDo-qXBXPaXfop-/exec',

  appName: 'FOL Maintenance',
  subtitle: 'Front of Line · SMT Die Attach',
  version: '1.2.0',

  // Show the "Try demo mode" option (examples only, nothing saved). Set to false to hide it.
  allowDemo: true,

  // Seconds before a request is treated as failed.
  requestTimeoutSeconds: 30
};
