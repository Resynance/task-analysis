import { describe, expect, it } from "vitest";
import { parseInterestApplicationCsv } from "@/lib/core-team-applications-interest-survey";

const SAMPLE_CSV = `"Timestamp","Username","Total score","Full Name","Full Name [Score]","Full Name [Feedback]","Email Address","Email Address [Score]","Email Address [Feedback]","Please detail any prior relevant experience you have for this role.","Please detail any prior relevant experience you have for this role. [Score]","Please detail any prior relevant experience you have for this role. [Feedback]","What is your typical weekly availability (e.g., '15-20 hours per week, mostly evenings')?","What is your typical weekly availability (e.g., '15-20 hours per week, mostly evenings')? [Score]","What is your typical weekly availability (e.g., '15-20 hours per week, mostly evenings')? [Feedback]"
"2026/06/11 6:16:44 PM EST","gracelynbrooke1404@gmail.com","0.00 / 8","Gracelyn Johnson-Anderson","-- / 0","","gracelynbrooke1404@gmail.com","-- / 0","","I have QA experience.","-- / 0","","20-60 hours per week","-- / 0",""
"2026/06/11 6:25:47 PM EST","maimoona2006kola@gmail.com","0.00 / 8","Maimoona Tooba","-- / 0","","Maimoona2006kola@gmail.com","-- / 0","","Fleet only.","-- / 0","","40-55","-- / 0",""`;

describe("core-team-applications-interest-survey", () => {
  it("parses survey responses with answers and scores", () => {
    const responses = parseInterestApplicationCsv(SAMPLE_CSV);
    expect(responses).toHaveLength(2);
    expect(responses[0]?.email).toBe("gracelynbrooke1404@gmail.com");
    expect(responses[0]?.fullName).toBe("Gracelyn Johnson-Anderson");
    expect(responses[0]?.totalScore).toBe("0.00 / 8");
    expect(responses[0]?.answers[0]?.question).toContain("prior relevant experience");
    expect(responses[0]?.answers[0]?.answer).toContain("QA experience");
    expect(responses[1]?.email).toBe("maimoona2006kola@gmail.com");
  });
});
