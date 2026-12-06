// Exercises the actual marketplace client against a mock transport, without a device or backend.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
let ts;
try { ts = require('typescript'); } catch { ts = require(process.env.TYPESCRIPT_MODULE || '/opt/nvm/versions/node/v22.16.0/lib/node_modules/typescript'); }
const root = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'src/services/marketplaceService.ts'), 'utf8');
const compiled = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
const calls = [];
let response;
const fake = {
  get: async (url, config) => { calls.push({method:'get', url, params:config?.params}); return {data:response}; },
  request: async (config) => { calls.push(config); return {data:response}; },
};
const mod = {exports:{}};
new Function('require','module','exports',compiled)((name)=>{ if(name==='./apiClient')return fake;throw new Error(`Unexpected import ${name}`); },mod,mod.exports);
const {marketplace:m, marketplaceError} = mod.exports;
const p = {total:0,page:1,limit:20,totalPages:0,hasMore:false};
let passed = 0;
async function check(name,fn,data,method,url,body,params){
  response = {success:true,data};
  await fn();
  const call = calls.pop();
  assert.equal(call.method,method,name);
  assert.equal(call.url,url,name);
  if(body!==undefined)assert.deepEqual(call.data,body,name);
  if(params!==undefined)assert.deepEqual(call.params,params,name);
  passed++;
  console.log(`PASS ${name}`);
}
(async()=>{
  await check('self profile',()=>m.profile(),{profile:{userId:'cg'},services:[],readiness:{isEligibleForDirectory:false}},'get','/profiles/caregiver/me');
  await check('explicit visibility consent',()=>m.visibility({directoryVisibleConsent:true}),{},'patch','/profiles/caregiver/visibility',{directoryVisibleConsent:true});
  await check('withdraw visibility',()=>m.visibility({directoryVisibleConsent:false}),{},'patch','/profiles/caregiver/visibility',{directoryVisibleConsent:false});
  await check('own services',()=>m.services(),{services:[]},'get','/caregiver/services/me',undefined,{includeArchived:false});
  await check('service detail',()=>m.service('s1'),{service:{id:'s1'}},'get','/caregiver/services/s1');
  await check('private draft',()=>m.saveService({title:'Home support',isPublished:false}),{service:{id:'s1'}},'post','/caregiver/services',{title:'Home support',isPublished:false});
  await check('edit service',()=>m.saveService({title:'Evening support'},'s1'),{service:{id:'s1'}},'patch','/caregiver/services/s1',{title:'Evening support'});
  await check('publish service',()=>m.publishService('s1',true),{},'post','/caregiver/services/s1/publish',{isPublished:true});
  await check('unpublish service',()=>m.publishService('s1',false),{},'post','/caregiver/services/s1/publish',{isPublished:false});
  await check('archive service',()=>m.archiveService('s1'),{archived:true},'delete','/caregiver/services/s1');
  await check('availability read',()=>m.availability(),{availability:{slots:[]}},'get','/caregiver/availability/me');
  const availability={availabilityStatus:null,scheduleTimezone:'Asia/Kolkata',slots:[]};
  await check('no automatic availability',()=>m.saveAvailability(availability),{availability:{slots:[]}},'put','/caregiver/availability/me',availability);
  await check('published services scoped',()=>m.discoverServices({targetPatientId:'p1',maxHourlyRate:400}),{services:[{service:{serviceId:'s1',caregiverId:'cg1',title:'Day Support',summary:'Companionship',serviceCity:'Bengaluru',rateType:'HOURLY',rateAmountInr:400,capabilities:[],supportedShifts:[]},caregiver:{caregiverId:'cg1',name:'Kavya',yearsOfExperience:5},availabilitySlots:[]}],pagination:p},'get','/care/discovery/services',undefined,{targetPatientId:'p1',maxHourlyRate:400});
  await check('requirements scoped',()=>m.requirements('p1'),{requirements:[]},'get','/marketplace/requirements/my',undefined,{patientId:'p1'});
  await check('assisted summary',()=>m.requirements('p1'),{mode:'ASSISTED_READ_ONLY',requirements:[],recruitmentStatus:{hasActiveSearch:false}},'get','/marketplace/requirements/my',undefined,{patientId:'p1'});
  const draft={patientId:'p1',title:'Morning support',status:'DRAFT',publicVisibilityConsent:false};
  await check('requirement private draft',()=>m.saveRequirement(draft),{requirement:{id:'r1'}},'post','/marketplace/requirements',draft);
  await check('requirement detail',()=>m.requirement('r1'),{requirement:{id:'r1'}},'get','/marketplace/requirements/r1');
  await check('requirement edit',()=>m.saveRequirement({title:'Morning support'},'r1'),{requirement:{id:'r1'}},'patch','/marketplace/requirements/r1',{title:'Morning support'});
  await check('explicit requirement publication',()=>m.publishRequirement('r1'),{},'post','/marketplace/requirements/r1/publish',{publicVisibilityConsent:true});
  await check('pause requirement',()=>m.pauseRequirement('r1'),{},'post','/marketplace/requirements/r1/pause',{});
  await check('close requirement',()=>m.closeRequirement('r1'),{},'post','/marketplace/requirements/r1/close',{status:'CLOSED',closedReason:'NO_LONGER_NEEDED'});
  await check('search opportunities',()=>m.opportunities({page:1,budgetType:'HOURLY',minRateInr:300,preferredRole:'DEMENTIA_SPECIALIST'}),{opportunities:[],pagination:p},'get','/marketplace/opportunities',undefined,{page:1,budgetType:'HOURLY',minRateInr:300,preferredRole:'DEMENTIA_SPECIALIST'});
  await check('saved opportunities',()=>m.opportunities({page:1,limit:15},true),{opportunities:[],pagination:p},'get','/marketplace/opportunities/saved',undefined,{page:1,limit:15});
  await check('opportunity detail',()=>m.opportunity('r1'),{opportunity:{requirementId:'r1'}},'get','/marketplace/opportunities/r1');
  await check('bookmark',()=>m.bookmark('r1',true),{},'post','/marketplace/opportunities/r1/save',{});
  await check('remove bookmark',()=>m.bookmark('r1',false),{},'delete','/marketplace/opportunities/r1/save');
  await check('report',()=>m.report('CAREGIVER_SERVICE','s1','SPAM_SCAM'),{},'post','/marketplace/reports',{targetType:'CAREGIVER_SERVICE',targetId:'s1',reasonCode:'SPAM_SCAM'});
  response={success:false,data:null};await assert.rejects(()=>m.profile(),/Unexpected marketplace response/);passed++;
  response={success:true,data:{}};await assert.rejects(()=>m.requirements('p1'),/Unexpected requirements response/);passed++;
  response={success:true,data:{opportunities:[]}};await assert.rejects(()=>m.opportunities({}),/Unexpected pagination response/);passed++;
  assert.equal(marketplaceError({response:{data:{error:{message:'Consent required'}}}}),'Consent required');passed++;
  console.log(`CG01 frontend client checks: ${passed} passed`);
})().catch(e=>{console.error(e);process.exitCode=1;});
