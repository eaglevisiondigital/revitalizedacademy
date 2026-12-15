"use strict";

function createFdcClient({ env, request = fetch }) {
  function keyForRequest() {
    const key = env("USDA_FDC_API_KEY")?.trim();
    if (!key || key === "DEMO_KEY") {
      throw Object.assign(new Error("Configure the protected USDA_FDC_API_KEY"), { status: 503 });
    }
    return key;
  }
  const lookup = async (path, body, signal) => {
    const key = keyForRequest();
    const endpoint = new URL(path, "https://api.nal.usda.gov/fdc/v1/");
    endpoint.searchParams.set("api_key", key);
    const response = await request(endpoint.href, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), signal,
    });
    if (!response.ok) {
      const limited = response.status === 429;
      throw Object.assign(new Error(limited ? "Food database provider limit reached" : "Food database provider unavailable"), {
        status: limited ? 429 : 502,
      });
    }
    const raw = await response.text();
    if (raw.length > 5000000) throw new Error("Provider response too large");
    return JSON.parse(raw);
  };
  lookup.assertConfigured = () => { keyForRequest(); };
  return lookup;
}

module.exports = { createFdcClient };
