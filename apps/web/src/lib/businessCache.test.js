import { expect, test } from "bun:test";
import { businessesApi } from "./api";
import { invalidateBusinesses, loadBusinesses, setBusinessCacheOwner } from "./business";

test("an old account's in-flight business response cannot replace the new account cache", async () => {
  const original = businessesApi.list;
  let resolveOld;
  const oldRequest = new Promise(resolve => { resolveOld = resolve; });
  const oldData = { businesses: [{ _id: "synthetic-old" }], defaultBusinessId: null };
  const newData = { businesses: [{ _id: "synthetic-new" }], defaultBusinessId: null };
  let calls = 0;
  businessesApi.list = () => { calls++; return calls === 1 ? oldRequest : Promise.resolve(newData); };
  try {
    setBusinessCacheOwner("synthetic-account-old");
    const first = loadBusinesses();
    setBusinessCacheOwner("synthetic-account-new");
    expect(await loadBusinesses()).toEqual(newData);
    resolveOld(oldData);
    await first;
    expect(await loadBusinesses()).toEqual(newData);
    expect(calls).toBe(2);
  } finally {
    businessesApi.list = original;
    setBusinessCacheOwner(null);
    invalidateBusinesses();
  }
});

test("invalidating an in-flight request allows a fresh business read", async () => {
  const original = businessesApi.list;
  let resolveOld;
  let calls = 0;
  businessesApi.list = () => {
    calls++;
    return calls === 1 ? new Promise(resolve => { resolveOld = resolve; }) : Promise.resolve({ businesses: [], defaultBusinessId: "fresh" });
  };
  try {
    invalidateBusinesses();
    const first = loadBusinesses();
    invalidateBusinesses();
    expect((await loadBusinesses()).defaultBusinessId).toBe("fresh");
    resolveOld({ businesses: [], defaultBusinessId: "stale" });
    await first;
    expect((await loadBusinesses()).defaultBusinessId).toBe("fresh");
  } finally {
    businessesApi.list = original;
    invalidateBusinesses();
  }
});
