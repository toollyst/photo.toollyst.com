/** Marks a key's label in Home's static HTML, for the boot script. */
export const KEY_LABEL = { 'data-home-key': '' };

/**
 * Run as the page's HTML is read, before the first paint: the static page
 * writes keys as a Mac does (⌘O), and off a Mac they are Ctrl+O from the
 * first frame, not only once the keymap starts. The same test as the
 * keymap's own. Home comes after this in the page, so its labels are
 * changed as they are read.
 */
const script = `try{if(!/Mac|iPhone|iPad|iPod/.test(navigator.platform||'Mac')){var o=new MutationObserver(function(){document.querySelectorAll('[data-home-key]').forEach(function(e){if(e.textContent.indexOf('⌘')===0)e.textContent='Ctrl+'+e.textContent.slice(1)})});o.observe(document,{childList:true,subtree:true});document.addEventListener('DOMContentLoaded',function(){o.disconnect()})}}catch(e){}`;

export function HomeBoot() {
  return (
    <script
      // biome-ignore lint/security/noDangerouslySetInnerHtml: our own constant, run before the first paint.
      dangerouslySetInnerHTML={{ __html: script }}
    />
  );
}
