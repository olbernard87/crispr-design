/* One answer per question, for the life of the page.

   Measured in Chrome before this existed, on a real run - one gene, two
   exons, back to the first: 16 requests to UCSC for 10 distinct URLs, six of
   them byte-identical repeats. Across three gene analyses, UniProt asked the
   same domain query twice. Reference annotation does not change while a tab
   is open, so there is no expiry: the memo lives as long as the page.

   It lives in its own module because TWO callers need it - js/data/ucsc.js
   and js/data/uniprot.js - and this project has already paid once for a
   mechanism written out by hand in several places (the cut-site identity,
   three copies, one of them free to drift). One implementation, one set of
   assertions.

   What is stored is the response TEXT, re-parsed on every read, so two
   callers can never be handed the same mutable object: fourteen call sites
   keep what they receive, and auditing all of them for mutation is a weaker
   guarantee than not sharing the object at all.

   In-flight requests are shared: anything asking for a URL already in the
   air waits for it instead of opening a second connection.

   A failed request is never stored - a transient 500 must not poison the
   rest of the session. */
const TEXT=new Map();            // url -> response text, oldest first
const FLIGHT=new Map();          // url -> Promise<string>
const MAX_ENTRIES=64;
const MAX_CHARS=4e6;             // ~8 MB of UTF-16, a dozen loci
let chars=0;

/** Test seam: the suite needs a known-cold cache between cases. */
export function resetFetchCache(){ TEXT.clear(); FLIGHT.clear(); chars=0; }

/** GET url, parse JSON, remember it. Throws on a non-2xx response. */
export async function cachedJson(url){
  const hit=TEXT.get(url);
  if(hit!==undefined){
    TEXT.delete(url); TEXT.set(url,hit);        // keep it, it is in use
    return JSON.parse(hit);
  }
  let p=FLIGHT.get(url);
  if(!p){
    p=(async()=>{
      const r=await fetch(url);
      /* The status travels with the error. A caller that caches an absence
         has to tell "the server answered, and its answer is no such track"
         (4xx - stable, cacheable) from "the request did not get through"
         (5xx, offline, timeout - transient, and caching it freezes a wrong
         answer for the life of the page). Reading that out of the message
         string would work until someone rewords the message. */
      if(!r.ok){ const e=new Error("HTTP "+r.status); e.status=r.status; throw e; }
      /* json() then stringify, rather than text() then parse: every stub in
         the suite implements json() and none implements text(), and making
         every caller's tests grow a method to suit this cache would be the
         cache dictating the contract. The round trip is what gives each
         reader its own object anyway. */
      return JSON.stringify(await r.json());
    })();
    FLIGHT.set(url,p);
  }
  let text;
  try{ text=await p; }
  finally{ FLIGHT.delete(url); }

  if(!TEXT.has(url)){ TEXT.set(url,text); chars+=text.length; }
  while(TEXT.size>MAX_ENTRIES||chars>MAX_CHARS){
    const oldest=TEXT.keys().next().value;
    if(oldest===undefined) break;
    chars-=TEXT.get(oldest).length; TEXT.delete(oldest);
  }
  return JSON.parse(text);
}
