// Opening screen from the "Splash · Memuat" design frames. CSS alone removes it, so it never stays stuck
// if scripts fail. It lives in the root layout and therefore does not return on client-side navigation.

export function SplashScreen() {
  return (
    <div className="splash" role="status">
      <div className="splash-wordmark">
        <span className="splash-mark" aria-hidden="true"><i /><i /></span>
        <strong>Translasi SIBI</strong>
      </div>
      <span className="splash-spinner" aria-hidden="true" />
      <span className="splash-label">Memuat...</span>
    </div>
  );
}
