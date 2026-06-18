/** Client-safe types for the core team interest application survey. */

export type CoreTeamInterestSurveyAnswer = {
  question: string;
  answer: string;
  score: string | null;
  feedback: string | null;
};

export type CoreTeamInterestSurveyResponse = {
  email: string;
  fullName: string;
  username: string | null;
  submittedAtRaw: string | null;
  submittedAtIso: string | null;
  totalScore: string | null;
  answers: CoreTeamInterestSurveyAnswer[];
};

export type CoreTeamApplicantInterestSurvey = CoreTeamInterestSurveyResponse;

export type CoreTeamInterestSurveyImportResult = {
  responseCount: number;
  responsesSaved: number;
  applicantsAdded: number;
  applicantsAlreadyListed: number;
  unmatchedEmails: string[];
  responsesFilePath: string;
  sourceCsvPath: string;
};
