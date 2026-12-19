// isolate: does the service return session but fastify serializes {}? Test schema serialization
import Fastify from 'fastify';
const app = Fastify({ logger: false });
app.post('/api/v1/auth/login', {
  schema: { response: { default: { type:'object', additionalProperties:true }, 200: { type:'object', properties: { session: { type:'object' } }, required:['session'] } } },
}, async () => ({ session: { accessToken: 'abc', tenantId: 't1', expiresAt: 123, actorRole: 'OWNER', refreshToken: 'r', email:'e@e.com', stationId:'s1' } }));
const res = await app.inject({method:'POST', url:'/api/v1/auth/login'});
console.log('MIN RES:', res.body);
process.exit(0);
