const fs = require("node:fs");
const path = require("node:path");
const { resolve } = require("../js/environment.js");
const publicFiles = require("../config/production-public-files.json");

const root = path.join(__dirname, "..");
const previewDatabase = "https://ferlxtisjxdvkjkgkqiy.supabase.co";
const [output, appOrigin] = process.argv.slice(2);
if (!output || !/^https:\/\/[a-z0-9-]+--revitalizedacademy\.netlify\.app$/.test(appOrigin || "")) {
  throw Error("Provide a new output directory and the expected RVA Netlify preview origin.");
}

const config = resolve({
  environment: "staging",
  supabaseUrl: previewDatabase,
  supabaseKey: process.env.RVA_CRM_PREVIEW_PUBLISHABLE_KEY,
  appOrigin,
  paymentMode: "synthetic"
});
const files = publicFiles.filter(file => file.startsWith("portal/") && file !== "portal/password-reset.html");
files.push("js/environment.js", "assets/images/revitalized-icon-approved.png",
  "assets/images/revitalized-logo-dark-approved-v69.png");

const policy = `connect-src ${previewDatabase}; form-action 'none'; base-uri 'none'`;
const bootstrap = `<meta http-equiv="Content-Security-Policy" content="${policy}">\n` +
  '<script src="/runtime-config.js"></script>\n<script src="/js/environment.js"></script>';
const html = fs.readFileSync(path.join(root, "portal/index.html"), "utf8")
  .replace('<html lang="en">', '<html lang="en" data-rva-crm-preview>')
  .replace("<head>", "<head>\n" + bootstrap)
  .replace('src="portal.js?v=', 'src="portal.js?v=crm-preview-');
if (!html.includes("data-rva-crm-preview") || !html.includes(bootstrap)) {
  throw Error("The portal shell changed and could not be bound to the preview.");
}

fs.mkdirSync(output);
try {
  for (const file of files) {
    const source = path.join(root, file);
    const destination = path.join(output, file);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    if (file === "portal/index.html") fs.writeFileSync(destination, html);
    else fs.copyFileSync(source, destination);
  }
  fs.writeFileSync(path.join(output, "runtime-config.js"), `window.RVA_PUBLIC_CONFIG = ${JSON.stringify(config)};\n`);
} catch (error) {
  fs.rmSync(output, { recursive: true, force: true });
  throw error;
}
console.log(JSON.stringify({ environment: config.environment, projectRef: config.projectRef, appOrigin }));
