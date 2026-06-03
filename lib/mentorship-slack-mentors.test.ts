import { describe, expect, it } from "vitest";
import {
  extractSlackUserMentions,
  parseMentorSlackUserIdsFromMessages,
} from "@/lib/mentorship-slack-mentors";

describe("mentorship-slack-mentors", () => {
  it("extracts Slack user mentions", () => {
    expect(
      extractSlackUserMentions(
        "mentors:\n\n<@U0A6DS9R70R> -- core\n<@U0A53MZ2JRL|miriam> -- lead",
      ),
    ).toEqual(["U0A6DS9R70R", "U0A53MZ2JRL"]);
  });

  it("parses mentors: block", () => {
    const parsed = parseMentorSlackUserIdsFromMessages([
      {
        text: `mentors:

<@U0A7TH1A4PK> -- core team
<@U0A60UBTPAN> -- core team
<@U0A602UD4RE> -- senior core, Mentoring lead`,
      },
    ]);
    expect(parsed?.source).toBe("mentors-block");
    expect(parsed?.mentorIds).toEqual([
      "U0A7TH1A4PK",
      "U0A60UBTPAN",
      "U0A602UD4RE",
    ]);
  });

  it("parses introduce your mentors before alongside", () => {
    const parsed = parseMentorSlackUserIdsFromMessages([
      {
        text: `Welcome to your mentorship pod!
I'd like to introduce your mentors, <@U0A64GGQVTN>, <@U0A59B38Z4L>, <@U0A5KFH80TH>, and <@U0A78QN42KE> alongside the rest of the group: <@U0ADRMJ13K9>, <@U0A6V855C2U>.
The goal of this channel is support.`,
      },
    ]);
    expect(parsed?.source).toBe("introduce-mentors");
    expect(parsed?.mentorIds).toEqual([
      "U0A64GGQVTN",
      "U0A59B38Z4L",
      "U0A5KFH80TH",
      "U0A78QN42KE",
    ]);
  });
});
