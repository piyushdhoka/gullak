// Website analytics (Umami Cloud). Loaded by src/app/+html.tsx; nothing in the pages themselves changes.
//
// Counted:
//   pageviews          the public website only: /, /how-it-works, /features, /faq, /install, /privacy.
//                      Not the signed-in app, not the Home Screen app, not local development.
//   download-android   a "Download for Android" link (the APK) was tapped           { page, label }
//   download-iphone    an "Add to iPhone" button was tapped                          { page }
//   get-gullak         the nav's "Get Gullak" button was tapped                     { page, os }
//   github-star        a "Star on GitHub" link was tapped (the nav pill or the page)  { page, from }
//   iphone-installed   Gullak was opened from an iPhone Home Screen for the first time (once per install)
//
// Finished Android downloads are also counted by GitHub itself: `npm run stats`.

import { APK_URL } from './app';
import { SITE_URL } from './seo';

export const UMAMI = {
  src: 'https://cloud.umami.is/script.js',
  websiteId: '3e220d21-243f-4c5b-a4e9-ab4faa963f3e',
  /** The tracker does nothing on any other host (localhost, previews). */
  domain: new URL(SITE_URL).hostname,
};

const PUBLIC_PATHS = ['/', '/how-it-works', '/features', '/faq', '/install', '/privacy'];

/**
 * Runs in the page before the Umami script loads (it must define the before-send handler first).
 * Plain ES5 in a string: it goes into the HTML as an inline script.
 */
export const ANALYTICS_SETUP = `(function(){try{
var HOST=${JSON.stringify(UMAMI.domain)},APK=${JSON.stringify(APK_URL)},PUBLIC=${JSON.stringify(PUBLIC_PATHS)};
var standalone=function(){return navigator.standalone===true||(window.matchMedia&&matchMedia('(display-mode: standalone)').matches);};
var signedIn=function(){try{return !!localStorage.getItem('gullak.auth');}catch(e){return false;}};
var os=function(){return document.documentElement.getAttribute('data-os')||'desktop';};
window.gullakBeforeSend=function(type,payload){
  if(type!=='event'||!payload)return payload;
  if(payload.name)return payload;
  var path;try{path=new URL(payload.url,location.origin).pathname;}catch(e){return false;}
  if(PUBLIC.indexOf(path)<0||standalone()||signedIn())return false;
  return payload;
};
if(location.hostname!==HOST)return;
var track=function(name,data){if(window.umami&&umami.track)umami.track(name,data);};
document.addEventListener('click',function(e){
  var a=e.target&&e.target.closest&&e.target.closest('a');if(!a)return;
  var href=a.getAttribute('href'),page=location.pathname,label=(a.textContent||'').trim().slice(0,40);
  if(href===APK)track('download-android',{page:page,label:label});
  else if(href==='/install'){if(a.closest('nav'))track('get-gullak',{page:page,os:os()});else track('download-iphone',{page:page});}
  else if(a.getAttribute('data-star')!==null)track('github-star',{page:page,from:a.closest('nav')?'nav':'page'});
},true);
addEventListener('load',function(){
  if(!standalone()||os()!=='ios'||!window.umami)return;
  try{if(localStorage.getItem('gullak.installed'))return;localStorage.setItem('gullak.installed','1');}catch(e){return;}
  track('iphone-installed');
});
}catch(e){}})();`;
