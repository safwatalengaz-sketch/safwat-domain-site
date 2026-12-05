import {sessionGate} from "./session.mjs";
import {createRouter} from "./router.mjs";
import manifest from "./assets-manifest.json" with {type:"json"};

export default createRouter({
 manifest,
 supabaseUrl:"https://ajkxaivtcwsefazfyqfm.supabase.co",
 siteOrigin:env=>env.REVIEW_ORIGIN,
 publishableKey:env=>env.STAGING_PUBLISHABLE,
 guard:sessionGate,
});
