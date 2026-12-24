import { describe, expect, it } from "vitest";
import { gtinIsValid, packFinding, readPackCode } from "@/lib/pack-code";

const GS = "\u001d";

describe("codes on medicine packs", () => {
  it("reads product, expiry, batch and serial from a GS1 code", () => {
    const c = readPackCode(`010890123456789017270531${"10"}AB123${GS}21SN-9`);
    expect(c).toMatchObject({ gtin: "08901234567890", gtinValid: true, expiry: "2027-05-31", batch: "AB123", serial: "SN-9" });
    expect(readPackCode(`]d2${GS}0108901234567890112601001727050010AB`)).toMatchObject({ made: "2026-01-31", expiry: "2027-05-31", batch: "AB" }); // day 00: end of the month
    expect(readPackCode("(01)08901234567890(17)270531(10)AB123")).toMatchObject({ expiry: "2027-05-31", batch: "AB123" });
  });
  it("reads a GS1 web address, and only names the site of any other", () => {
    expect(readPackCode("https://id.gs1.org/01/08901234567890/10/AB%2F1?17=270531")).toMatchObject({ gtin: "08901234567890", batch: "AB/1", expiry: "2027-05-31", site: "id.gs1.org" });
    expect(readPackCode("https://maker.example/verify?x=1")).toMatchObject({ gtin: null, site: "maker.example", batch: null });
  });
  it("takes a plain number as the product, and checks its last digit", () => {
    expect(readPackCode(" 4006381333931 ")).toMatchObject({ gtin: "4006381333931", gtinValid: true, expiry: null });
    expect(readPackCode("4006381333932").gtinValid).toBe(false);
    expect(gtinIsValid("96385074")).toBe(true);
    expect(gtinIsValid("123")).toBe(false);
  });
  it("does not make up fields from other text", () => {
    for (const text of ["Batch AB123 Exp 05/27", "10", "", "0108901234", "99887766554433221100", "17999999"]) {
      expect(readPackCode(text)).toMatchObject({ expiry: null, batch: null, serial: null });
    }
    expect(readPackCode("010890123456789017271399").expiry).toBeNull(); // there is no month 13
  });
  it("puts an expired pack before everything else, and never says genuine", () => {
    const pack = (yymmdd: string, gtin = "08901234567890") => readPackCode(`01${gtin}17${yymmdd}10A`);
    expect(packFinding(pack("261223", "08901234567894"), "2026-12-24")).toBe("expired");
    expect(packFinding(pack("261224"), "2026-12-24")).toBe("expires_soon"); // still good on its last day
    expect(packFinding(pack("280101"), "2026-12-24")).toBe("readable");
    expect(packFinding(pack("280101", "08901234567894"), "2026-12-24")).toBe("bad_number");
    expect(packFinding(readPackCode("hello"), "2026-12-24")).toBe("unknown");
  });
});
