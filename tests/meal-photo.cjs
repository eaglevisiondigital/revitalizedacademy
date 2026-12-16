"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");

test('meal photo sends preparation context to OpenAI and scales only USDA nutrients', async () => {
  const { createHandler } = require('../netlify/lib/member-food-lookup.cjs');
  const { normalize } = require('../netlify/lib/fooddata.cjs');
  const apple = require('./fixtures/usda-foods.json').foods.find(food => food.fdcId === 1750340);
  const hosts = [];
  const handler = createHandler({
    mealPhoto: true,
    env: name => ({ OPENAI_API_KEY: 'ai-fixture', USDA_FDC_API_KEY: 'fdc-fixture' })[name],
    project: () => ({ supabaseUrl: 'https://fixture.supabase.co', supabaseKey: 'fixture-anon' }),
    async request(url, init) {
      const endpoint = new URL(url);
      hosts.push(endpoint.hostname);
      if (endpoint.hostname === 'fixture.supabase.co') {
        return Response.json(init.headers.Authorization === 'Bearer member' ? '06caa278-92a4-4805-91d9-e20227a590b7' : null);
      }
      if (endpoint.hostname === 'api.openai.com') {
        const body = JSON.parse(init.body);
        assert.equal(body.store, false);
        assert.deepEqual(JSON.parse(body.input[0].content[0].text), {
          origin: 'home', preparation: 'Baked with oil', note: 'No added sugar',
        });
        assert.match(body.input[0].content[1].image_url, /^data:image\/jpeg;base64,/);
        return Response.json({ status: 'completed', output: [{ type: 'message',
          content: [{ type: 'output_text', text: JSON.stringify({ label: 'Apple', foods: [{ query: 'apple', grams: 150 }] }) }],
        }] });
      }
      assert.equal(endpoint.hostname, 'api.nal.usda.gov');
      assert.equal(endpoint.searchParams.get('api_key'), 'fdc-fixture');
      return Response.json(endpoint.pathname.endsWith('/search') ? { foods: [apple] } : [apple]);
    },
  });
  const invoke = (body, bearer = 'member') => handler(new Request('https://example.test/', {
    method: 'POST', headers: { Authorization: 'Bearer ' + bearer }, body: JSON.stringify(body),
  }));
  const input = { image: '/9j/AAAA', origin: 'home', preparation: 'Baked with oil', note: 'No added sugar' };
  assert.equal((await invoke(input, 'other')).status, 403);
  assert.deepEqual(hosts.splice(0), ['fixture.supabase.co']);
  assert.deepEqual(await (await invoke({ action: 'availability' })).json(), { available: true });
  assert.deepEqual(hosts.splice(0), ['fixture.supabase.co']);
  const response = await invoke(input);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.foods[0].fdcId, apple.fdcId);
  assert.equal(data.foods[0].grams, 150);
  assert.equal(data.nutrients.energy_kcal, Math.round(normalize(apple).nutrition.energy_kcal * 150) / 100);
  assert.match(data.note, /Home-prepped.*Baked with oil.*No added sugar/);
});
