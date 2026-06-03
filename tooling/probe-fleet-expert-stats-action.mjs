const userId = process.argv[2] ?? "5654a3a3-de2f-4823-a868-98a5cb434a44";
const cookie = process.argv[3] ?? "";

const template = decodeURIComponent(
  "%5B%22%22%2C%7B%22children%22%3A%5B%22(platform)%22%2C%7B%22children%22%3A%5B%22dashboard%22%2C%7B%22children%22%3A%5B%22data%22%2C%7B%22children%22%3A%5B%22experts%22%2C%7B%22children%22%3A%5B%5B%22expertId%22%2C%2249f45a16-991d-4d2b-bdd3-4832ca9e7f34%22%2C%22d%22%2Cnull%5D%2C%7B%22children%22%3A%5B%22__PAGE__%22%2C%7B%7D%2Cnull%2Cnull%2C0%5D%7D%2Cnull%2Cnull%2C0%5D%7D%2Cnull%2Cnull%2C0%5D%7D%2Cnull%2Cnull%2C0%5D%7D%2Cnull%2Cnull%2C4%5D%7D%2Cnull%2Cnull%2C8%5D%7D%2Cnull%2Cnull%2C24%5D",
);
const data = JSON.parse(template);
function replaceExpertId(value) {
  if (Array.isArray(value)) {
    if (value.length >= 2 && value[0] === "expertId") value[1] = userId;
    value.forEach(replaceExpertId);
  } else if (value && typeof value === "object") {
    Object.values(value).forEach(replaceExpertId);
  }
}
replaceExpertId(data);
const routerTree = encodeURIComponent(JSON.stringify(data))
  .replace(/%28/g, "(")
  .replace(/%29/g, ")");

const origin = "https://fleetai.com";
const url = `${origin}/dashboard/data/experts/${encodeURIComponent(userId)}`;
const baseHeaders = cookie ? { cookie } : {};

const html = await fetch(url, { headers: baseHeaders }).then((r) => r.text());
const rsc = await fetch(url, {
  headers: {
    ...baseHeaders,
    accept: "text/x-component",
    RSC: "1",
    "next-router-state-tree": routerTree,
  },
}).then((r) => r.text());

const chunkPaths = [
  ...new Set(
    [...`${html}\n${rsc}`.matchAll(/\/_next\/static\/chunks\/[^"'\\\s)]+/g)].map(
      (m) => m[0],
    ),
  ),
];

console.log("chunk paths", chunkPaths.length);

const statsTerms = [
  "totalSubmissions",
  "avgCreationTimeSeconds",
  "tasksNeedingReview",
  "acceptanceRate",
];

for (const path of chunkPaths) {
  const js = await fetch(`${origin}${path}`, { headers: baseHeaders }).then((r) =>
    r.text(),
  );
  for (const term of statsTerms) {
    if (!js.includes(term)) continue;
    console.log("\nHIT", term, "in", path);
    console.log(js.match(new RegExp(`.{0,80}${term}.{0,120}`))?.[0]);
    const actionPatterns = [
      /createServerReference\("([0-9a-f]{40})"\)/g,
      /createServerReference\('([0-9a-f]{40})'\)/g,
      /callServer\("([0-9a-f]{40})"/g,
      /"([0-9a-f]{40})"\s*,\s*null\s*,\s*null/g,
    ];
    for (const pattern of actionPatterns) {
      const matches = [...js.matchAll(pattern)].map((m) => m[1]);
      if (matches.length) console.log(" actions via", pattern, matches.slice(0, 5));
    }
    const near = [
      ...js.matchAll(/createServerReference\("([0-9a-f]{40})"\)[\s\S]{0,800}totalSubmissions/g),
    ];
    if (near.length) console.log(" near action", near.map((m) => m[1]));
  }
}
