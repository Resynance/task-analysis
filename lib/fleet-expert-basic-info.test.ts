import { describe, expect, it } from "vitest";
import {
  parseFleetExpertBasicInfoResponse,
  parseFleetExpertProfileRow,
} from "@/lib/fleet-expert-basic-info";

describe("parseFleetExpertProfileRow", () => {
  it("parses Supabase profiles row", () => {
    expect(
      parseFleetExpertProfileRow({
        id: "16b968ca-5c19-462c-997a-f4672070c6ff",
        full_name: "Test Writer",
        email: "writer@example.com",
      }),
    ).toEqual({
      userId: "16b968ca-5c19-462c-997a-f4672070c6ff",
      fullName: "Test Writer",
      email: "writer@example.com",
    });
  });
});

describe("parseFleetExpertBasicInfoResponse", () => {
  it("parses expert object from RSC payload", () => {
    const body = [
      '0:{"expert":{"user_id":"c0b33fd1-7a38-4fe6-9b1e-8279dc63f4da","full_name":"Ada Lovelace","email":"ada@example.com","created_at":"2026-01-01T00:00:00Z"}}',
    ].join("\n");

    const parsed = parseFleetExpertBasicInfoResponse(
      body,
      "c0b33fd1-7a38-4fe6-9b1e-8279dc63f4da",
    );
    expect(parsed).toEqual({
      userId: "c0b33fd1-7a38-4fe6-9b1e-8279dc63f4da",
      fullName: "Ada Lovelace",
      email: "ada@example.com",
    });
  });

  it("returns null when user id does not match", () => {
    const body =
      '0:{"profile":{"id":"other-id","full_name":"Someone","email":"x@example.com"}}';
    expect(parseFleetExpertBasicInfoResponse(body, "expected-id")).toBeNull();
  });
});
