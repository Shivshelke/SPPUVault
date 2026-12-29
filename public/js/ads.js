// Avoid showing ads during sign-in, admin work or a premium session.
async function loadPortalAds(status) {
  if (status?.isPremium || document.querySelector('script[data-portal-ad]')) return;
  const script=document.createElement('script');
  script.async=true;
  script.dataset.portalAd='1';
  script.crossOrigin='anonymous';
  script.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-6906861946957043';
  document.head.append(script);
}
if (!document.querySelector('script[src^="/js/main.js"]')) {
  fetch('/student/status').then(r=>r.ok?r.json():Promise.reject()).then(loadPortalAds).catch(()=>{});
}
