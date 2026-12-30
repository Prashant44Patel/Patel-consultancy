import {it,expect,vi} from 'vitest';
import google from '../../team/google.js';

const env = {GOOGLE_CLIENT_ID:'client', GOOGLE_CLIENT_SECRET:'secret', GOOGLE_REDIRECT_URI:'http://localhost/api/google/callback'};
async function attempt({verified=true,valid=true,must=false}={}) {
  const send = vi.fn(), begin = vi.fn(()=>({'set-cookie':'mis=session'}));
  const request = vi.fn().mockResolvedValueOnce(Response.json({access_token:'token'}))
    .mockResolvedValueOnce(Response.json({email:'Member@gmail.com',email_verified:verified}));
  const member = {must,totpon:1};
  const D = {get:vi.fn(()=>member)};
  const api = google({send,begin,D,locked:vi.fn()},env,request);
  const q = {headers:{host:'localhost'}};
  api['GET google'](q,null);
  const start = send.mock.calls[0];
  const params = new URL(start[3].url).searchParams;
  expect(params.get('client_id')).toBe('client');
  q.headers.cookie = start[5]['set-cookie'].split(';')[0];
  params.set('code','example');
  if (!valid) params.set('state','wrong');
  await api['GET google/callback'](q,null,null,params);
  return {request,begin,D,member,q};
}
it('continues verified Google login with second factor pending',async()=>{
  const {begin,D,member,q,request}=await attempt();
  expect(request).toHaveBeenCalledTimes(2);
  expect(D.get).toHaveBeenCalledWith(expect.stringContaining('off=0'),'member@gmail.com');
  expect(begin).toHaveBeenCalledWith(q,member,0);
});
it('rejects invalid state before token exchange',async()=>{
  expect((await attempt({valid:false})).request).not.toHaveBeenCalled();
});
it('rejects unverified or unactivated accounts',async()=>{
  expect((await attempt({verified:false})).begin).not.toHaveBeenCalled();
  expect((await attempt({must:true})).begin).not.toHaveBeenCalled();
});
