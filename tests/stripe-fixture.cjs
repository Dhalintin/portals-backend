const Stripe=require('stripe');
function stripeFixture(mock,organizationIds=[]){
 const adapter=require('../.test-build/lib/stripe'),keys=['STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET','STRIPE_SCHOOL_ACCOUNTS','ONLINE_PAYMENT_PROVIDER'];
 const before=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 Object.assign(process.env,{STRIPE_SECRET_KEY:'sk_test_fixture_only',STRIPE_WEBHOOK_SECRET:'whsec_fixture_only',ONLINE_PAYMENT_PROVIDER:'stripe',STRIPE_SCHOOL_ACCOUNTS:JSON.stringify(Object.fromEntries(organizationIds.map((id,i)=>[id,'acct_fixture'+i])))});
 const fixtureId=require('node:crypto').randomBytes(6).toString('hex');
 const sdk=new Stripe('sk_test_fixture_only'),sessions=new Map(),charges=new Map(),byKey=new Map(),calls=[];let failCreate=false;
 const client={webhooks:sdk.webhooks,checkout:{sessions:{create:async(body,options)=>{
  calls.push({body,options});if(failCreate){failCreate=false;throw Error('Fixture outage');}if(byKey.has(options.idempotencyKey))return byKey.get(options.idempotencyKey);
  const id='cs_test_fixture'+fixtureId+(sessions.size+1),session={id,metadata:body.metadata,client_reference_id:body.client_reference_id,mode:'payment',currency:'ngn',amount_total:body.line_items[0].price_data.unit_amount,livemode:false,status:'open',payment_status:'unpaid',payment_intent:null,url:'https://checkout.stripe.com/c/pay/'+id,_intentData:body.payment_intent_data};sessions.set(id,session);byKey.set(options.idempotencyKey,session);return session;
 },retrieve:async id=>{if(!sessions.has(id))throw Error('Unknown fixture session');return sessions.get(id);}}},charges:{retrieve:async id=>{if(!charges.has(id))throw Error('Unknown fixture charge');return charges.get(id);}}};
 mock.method(adapter.stripeGateway,'client',()=>client);
 return {adapter,client,sessions,charges,calls,failNext(){failCreate=true;},complete(id){const s=sessions.get(id),charge={id:'ch_'+id,amount:s.amount_total,currency:'ngn',metadata:s.metadata,created:Math.floor(Date.now()/1000),amount_refunded:0,refunded:false,disputed:false};charges.set(charge.id,charge);Object.assign(s,{status:'complete',payment_status:'paid',payment_intent:{id:'pi_'+id,status:'succeeded',currency:'ngn',amount_received:s.amount_total,created:charge.created,transfer_data:s._intentData.transfer_data,latest_charge:charge}});return s;},signed(type,object){const event={id:'evt_'+type.replaceAll('.','_')+'_'+object.id,type,livemode:false,data:{object}},raw=JSON.stringify(event);return {raw,signature:sdk.webhooks.generateTestHeaderString({payload:raw,secret:process.env.STRIPE_WEBHOOK_SECRET})};},restore(){for(const key of keys)if(before[key]===undefined)delete process.env[key];else process.env[key]=before[key];}};
}
module.exports={stripeFixture};
