import { describe, expect, it } from "vitest";
import { assertPermission } from "../src/index";

describe("@atithiflow/server RBAC guard", () => {
  it("allows owner full permissions and restricts staff to self-service", () => {
    expect(() => assertPermission({ uid: "u1", orgId: "o1", role: "owner" }, "view_financials")).not.toThrow();
    expect(() =>
      assertPermission({ uid: "u2", orgId: "o1", role: "staff", staffId: "stf-1" }, "staff_self_service"),
    ).not.toThrow();
    expect(() =>
      assertPermission({ uid: "u2", orgId: "o1", role: "staff", staffId: "stf-1" }, "view_financials"),
    ).toThrow(/Forbidden/);
    expect(() => assertPermission({ uid: "u3", orgId: "o1", role: "kitchen" }, "manage_inventory")).not.toThrow();
    expect(() => assertPermission({ uid: "u3", orgId: "o1", role: "kitchen" }, "manage_hrms")).toThrow(/Forbidden/);
  });
});
