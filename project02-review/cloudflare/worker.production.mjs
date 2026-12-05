import {createRouter} from "./router.mjs";
import manifest from "./assets-manifest.production.json" with {type:"json"};

export default createRouter({
 manifest,
 supabaseUrl:"https://ihxhdvyzyonphrrufhdw.supabase.co",
 siteOrigin:()=>"https://safwatalengaz.com",
 publishableKey:env=>/^sb_publishable_[A-Za-z0-9_-]+$/.test(env.PRODUCTION_PUBLISHABLE??"")?env.PRODUCTION_PUBLISHABLE:null,
 production:true,
});
