import{a as e}from"./index-DD7GAknR.js";import{Br as t,Nr as n,Pr as r,ii as i}from"./mastra-CcCHrqgq.js";var a=e(i(),1),o=[25,50,100,200,400];function s(e){return`getAttachmentCapabilities`in e&&typeof e.getAttachmentCapabilities==`function`}function c(e){return`getTemperatureCapabilities`in e&&typeof e.getTemperatureCapabilities==`function`}function l(e){return`getStructuredOutputCapabilities`in e&&typeof e.getStructuredOutputCapabilities==`function`}function u(e){return`getReasoningCapabilities`in e&&typeof e.getReasoningCapabilities==`function`}async function d(e,t,n=`utf-8`){let r=Math.random().toString(36).substring(2,15),i=`${e}.${process.pid}.${Date.now()}.${r}.tmp`;try{await a.default.writeFile(i,t,n);for(let t=0;;t+=1)try{await a.default.rename(i,e);break}catch(e){let n=o[t];if(!(process.platform===`win32`&&e instanceof Error&&`code`in e&&(e.code===`EPERM`||e.code===`EBUSY`))||n===void 0)throw e;await new Promise(e=>setTimeout(e,n))}}catch(e){try{await a.default.unlink(i)}catch{}throw e}}async function f(e){let n=[];for(let r of e)t(r)&&n.push(r);let i={},a={},o={},d={},f={},p={},m=[];for(let e of n){let t=null;for(let n=1;n<=3;n++)try{t=await e.fetchProviders();break}catch{if(n<3){let e=Math.min(1e3*2**(n-1),5e3);await new Promise(t=>setTimeout(t,e))}}if(!t){m.push(r(e));continue}let n=r(e),h=n===`models.dev`,g=s(e)?e.getAttachmentCapabilities():void 0,_=c(e)?e.getTemperatureCapabilities():void 0,v=l(e)?e.getStructuredOutputCapabilities():void 0,y=u(e)?e.getReasoningCapabilities():void 0;for(let[e,r]of Object.entries(t)){let t=h?e:e===n?n:`${n}/${e}`;i[t]=r,a[t]=r.models.sort(),g?.[e]&&(o[t]=g[e]),_?.[e]&&(d[t]=_[e]),v?.[e]&&(f[t]=v[e]),y?.[e]&&(p[t]=y[e])}}return{providers:i,models:a,attachmentCapabilities:o,temperatureCapabilities:d,structuredOutputCapabilities:f,reasoningCapabilities:p,failedGateways:m}}function p(e){return`/**
 * THIS FILE IS AUTO-GENERATED - DO NOT EDIT
 * Generated from model gateway providers
 */

/**
 * Provider models mapping type
 * This is derived from the JSON data and provides type-safe access
 */
export type ProviderModelsMap = {
${Object.entries(e).map(([e,t])=>{let n=t.map(e=>`'${e}'`),r=/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(e)?e:`'${e}'`,i=`  readonly ${r}: readonly [${n.join(`, `)}];`;return i.length>120?`  readonly ${r}: readonly [\n${t.map(e=>`    '${e}',`).join(`
`)}\n  ];`:i}).join(`
`)}
};

/**
 * Union type of all registered provider IDs
 */
export type Provider = keyof ProviderModelsMap;

/**
 * Provider models mapping interface
 */
export interface ProviderModels {
  [key: string]: string[];
}

/**
 * OpenAI-compatible model ID type
 * Dynamically derived from ProviderModelsMap
 * Full provider/model paths (e.g., "openai/gpt-4o", "anthropic/claude-3-5-sonnet-20241022")
 */
export type ModelRouterModelId =
  | {
      [P in Provider]: \`\${P}/\${ProviderModelsMap[P][number]}\`;
    }[Provider]
  | \`mastra/\${ProviderModelsMap['openrouter'][number]}\`
  | (string & {});

/**
 * Extract the model part from a ModelRouterModelId for a specific provider
 * Dynamically derived from ProviderModelsMap
 * Example: ModelForProvider<'openai'> = 'gpt-4o' | 'gpt-4-turbo' | ...
 */
export type ModelForProvider<P extends Provider> = ProviderModelsMap[P][number];
`}async function m(e,t,r,i,o,s,c,l,u={}){let f=a.default.dirname(e),m=a.default.dirname(t);await a.default.mkdir(f,{recursive:!0}),await a.default.mkdir(m,{recursive:!0});let h={providers:r,...u.includeModelsKey?{models:i}:{},version:`1.0.0`};await d(e,JSON.stringify(h,null,2),`utf-8`),await d(t,p(i),`utf-8`);let g=a.default.join(f,`capabilities`),_=o&&Object.keys(o).length>0||s&&Object.keys(s).length>0||c&&Object.keys(c).length>0||l&&Object.keys(l).length>0;if(await a.default.rm(g,{recursive:!0,force:!0}),_){await a.default.mkdir(g,{recursive:!0});let e=new Set([...o?Object.keys(o):[],...s?Object.keys(s):[],...c?Object.keys(c):[],...l?Object.keys(l):[]]);for(let t of e){let e={};o?.[t]&&(e.attachment=o[t]),s?.[t]&&(e.temperature=s[t]),c?.[t]&&(e.structuredOutput=c[t]),l?.[t]&&(e.reasoning=l[t]),await d(a.default.join(g,n(t)),JSON.stringify(e,null,2),`utf-8`)}}}export{f as fetchProvidersFromGateways,m as writeRegistryFiles};