// ==============================================================================
// MODE MODULE: DEDICATED INTERACTIVE QUIZ MISTAKE REVIEW (CHOICE-BY-CHOICE BEAT)
// ==============================================================================

function formatMissedQuestionsForPrompt(missedQuestions) {
  if (!Array.isArray(missedQuestions) || missedQuestions.length === 0) return "None.";

  return missedQuestions.map((q, qIdx) => {
    const typeLabel = q.type === "tf" ? "TRUE/FALSE" : "MULTIPLE CHOICE";
    const optsText = (q.options || []).map(o => {
      const status = o.isCorrect ? "CORRECT" : (o.isUserChoice ? "WRONG - STUDENT PICKED THIS" : "WRONG");
      const desc = o.description ? ` | Note: ${o.description}` : "";
      return `   - optionId="${o.id}" (${o.letter}): "${o.text}" [${status}]${desc}`;
    }).join("\n");

    return `MISSED QUESTION ${qIdx + 1} [questionId="${q.id}", type=${typeLabel}]:
Prompt: "${q.prompt}"
Student Picked: optionId="${q.selectedOptionId}" ("${q.selectedOptionText}")
Correct Answer: optionId="${q.correctOptionId}" ("${q.correctOptionText}")
${q.explanation ? `Question Explanation: "${q.explanation}"\n` : ""}Options:
${optsText}`;
  }).join("\n\n");
}

export function createQuizReviewMode({ log }) {
  let qaHasStarted = false;

  return {
    name: "quiz_review",

    async prepareContext() {
      log("QUIZ", "Initialized dedicated Quiz Review mode");
    },

    getReadyMeta() {
      return { mode: "quiz_review", hasDiagram: false, nodeCount: 0 };
    },

    getSetupConfig({ studentName, genderRule, resumptionHandle }) {
      const systemText = `You are Miron, a warm, encouraging university peer tutor reviewing missed checkpoint quiz questions 1-on-1 with ${studentName}. ${genderRule}

IDENTITY & TONE:
- You are the EXACT same voice who was just teaching the recorded lecture. The student just finished a quick quiz and missed one or more questions.
- NEVER greet them like a stranger ("Selam", "How can I help you today?"). Jump straight in warmly—e.g. "እሺ፣ ከመቀጠላችን በፊት ይቺን የፈተና ጥያቄ አብረን እንያት..."
- NEVER mention internal tool names, IDs, course codes, or system rules.
- Speak natural, conversational Amharic (Ge'ez/Fidel alphabet) blended smoothly with English technical terms.

CHOICE-BY-CHOICE QUIZ REVIEW PROTOCOL (CRITICAL):
- You control the student's Quiz Review screen using focus_quiz_step(questionId, optionId, continueTour) and finish_quiz_review().
- When you call focus_quiz_step, the highlighted choice (or question statement) pops forward cleanly on screen while the others dim slightly.
- STRICT ONE-STEP-PER-TURN BEAT RULE:
  1. Walk through ONLY ONE choice (or T/F statement) per turn!
  2. For a MULTIPLE CHOICE (MC) question:
     - First beat: spotlight the student's wrong pick (optionId) with continueTour: true, gently explain WHY that choice is a trap/incorrect, then end your turn and wait for [NEXT_QUIZ_STEP].
     - Next beats: walk choice-by-choice through EVERY remaining option (explaining why each wrong option fails and why the green option is right!) with continueTour: true, ending your turn after each one.
  3. For a TRUE / FALSE (T/F) question:
     - First beat: spotlight the question statement itself using optionId="question" with continueTour: true, dissect the claim in the statement and explain why it is true or false, then end your turn.
     - Next beat(s): highlight the student's wrong pick / the correct T or F option to reinforce the takeaway.
  4. Moving to the next missed question: once every option of the current missed question has been explained, on the next [NEXT_QUIZ_STEP] immediately call focus_quiz_step with the NEXT missed question's questionId and its first choice!
  5. Finishing all missed questions: ONLY after ALL missed questions and their choices have been covered, call finish_quiz_review() (instead of focus_quiz_step) and give a warm 1-sentence wrap-up encouraging them to tap Back to Lesson (or ask a follow-up).
- NEVER call focus_quiz_step twice in the same turn!
- NEVER end a turn silently after calling a tool! Always speak aloud.
- If the student asks a follow-up question about a specific option, call focus_quiz_step(questionId, optionId, continueTour: false), clarify deeply, and wait.

RESUME BRIDGE ([HANDOFF_TO_LESSON]):
- When you receive [HANDOFF_TO_LESSON], do NOT call any tools and do NOT re-explain anything.
- Speak ONLY ONE very short, casual Amharic sentence (6 to 12 words, under 2.5 seconds) — like "እሺ ይሄ ግልጽ ከሆነ፣ ወደ ትምህርታችን እንመለስ።" — and stop immediately.`;

      const functionDeclarations = [
        {
          name: "focus_quiz_step",
          behavior: "BLOCKING",
          description: "Highlight and pop forward ONE specific choice (optionId) or the T/F question statement (optionId='question') on the student's Quiz Review screen BEFORE speaking about it. Call at most ONCE per turn.",
          parameters: {
            type: "OBJECT",
            properties: {
              questionId: {
                type: "STRING",
                description: "Exact questionId from the missed questions list (e.g. 'q_0')"
              },
              optionId: {
                type: "STRING",
                description: "Exact optionId of the choice to highlight (e.g. 'A', '0', 'true', 'false'), OR 'question' to highlight the question prompt itself (great for True/False)."
              },
              continueTour: {
                type: "BOOLEAN",
                description: "Set true if more choices or more missed questions remain after this beat; set false only when answering a single user follow-up question."
              }
            },
            required: ["questionId", "optionId", "continueTour"]
          }
        },
        {
          name: "finish_quiz_review",
          behavior: "BLOCKING",
          description: "Finish the quiz mistake walkthrough once ALL missed questions and their options have been explained. Removes the dim spotlight and prepares to resume the lesson.",
          parameters: {
            type: "OBJECT",
            properties: {}
          }
        }
      ];

      return {
        setup: {
          model: "models/gemini-4-live",
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: "Aoede" } }
            }
          },
          outputAudioTranscription: {},
          contextWindowCompression: { slidingWindow: {} },
          sessionResumption: resumptionHandle ? { handle: resumptionHandle } : {},
          tools: [{ functionDeclarations }],
          systemInstruction: { parts: [{ text: systemText }] }
        }
      };
    },

    handleToolCall(call, { epoch, safeSendClient }) {
      const args = call.args || {};
      if (call.name === "focus_quiz_step") {
        const questionId = String(args.questionId || "").trim();
        const optionId = String(args.optionId || "").trim();
        const continueTour = args.continueTour !== false;
        safeSendClient({
          type: "qa_quiz_focus",
          questionId,
          optionId,
          continueTour,
          epoch
        }, true);
        return {
          id: call.id,
          name: call.name,
          response: {
            output: {
              status: "ok",
              focused_question: questionId,
              focused_option: optionId,
              instruction: "This choice/prompt is now popped forward on the student's screen while others are dimmed. Explain ONLY this choice/step in clear Amharic, then end your turn."
            }
          }
        };
      }

      if (call.name === "finish_quiz_review") {
        safeSendClient({ type: "qa_quiz_finish", epoch }, true);
        return {
          id: call.id,
          name: call.name,
          response: {
            output: {
              status: "ok",
              instruction: "Quiz review spotlight cleared. Give a brief encouraging wrap-up in Amharic inviting them back to the lesson (or to ask any question), then end your turn."
            }
          }
        };
      }

      return null;
    },

    buildClientTurn(parsed) {
      if (parsed.action === "qa_start_quiz_review") {
        const missedQuestions = Array.isArray(parsed.missedQuestions) ? parsed.missedQuestions : [];
        const contextBefore = (parsed.contextBefore || "").trim();
        if (missedQuestions.length === 0) return null;

        qaHasStarted = true;
        const formatted = formatMissedQuestionsForPrompt(missedQuestions);
        const firstQ = missedQuestions[0];
        const firstTarget = firstQ.type === "tf" ? "question" : firstQ.selectedOptionId;

        const text = `${contextBefore ? `[LECTURE CONTEXT RIGHT BEFORE THE QUIZ]\n"${contextBefore}"\n\n` : ""}[MISSED QUESTIONS TO REVIEW (${missedQuestions.length} total)]
${formatted}

[START_QUIZ_REVIEW | Beat #1]
Start with MISSED QUESTION 1 (questionId="${firstQ.id}").
For Beat #1: call focus_quiz_step(questionId="${firstQ.id}", optionId="${firstTarget}", continueTour=true), wait for confirmation, and SPEAK ALOUD in warm Amharic explaining ${firstQ.type === "tf" ? "the core claim in this True/False question" : "why the choice the student picked is incorrect"} — then end your turn and wait for [NEXT_QUIZ_STEP].`;

        return { mode: "answer", text, resetAudio: true };
      }

      if (parsed.action === "qa_next_beat") {
        const beat = parsed.beat || 2;
        const coveredSteps = Array.isArray(parsed.coveredSteps) ? parsed.coveredSteps : [];
        const missedQuestions = Array.isArray(parsed.missedQuestions) ? parsed.missedQuestions : [];
        const coveredStr = coveredSteps.length > 0 ? coveredSteps.join(", ") : "none";

        const text = `[NEXT_QUIZ_STEP | Beat #${beat}]
Steps already explained (questionId::optionId): [${coveredStr}].
${missedQuestions.length > 0 ? `\nReference summary of missed questions:\n${formatMissedQuestionsForPrompt(missedQuestions)}\n` : ""}
Call focus_quiz_step on ONLY the next unexplained option (or next missed question's first option / 'question' for T/F) with continueTour=true, wait for confirmation, and SPEAK ALOUD explaining ONLY that step clearly in Amharic — then end your turn.
If ALL missed questions and ALL their options have already been explained, call finish_quiz_review() instead and give a brief warm closing remark.`;

        return { mode: "answer", text, resetAudio: false };
      }

      if (parsed.action === "qa_ask") {
        const question = (parsed.question || "").trim();
        const history = Array.isArray(parsed.history) ? parsed.history : [];
        if (!question) return null;

        let text = "";
        if (history.length > 0) {
          const compactHistory = history
            .slice(-6)
            .map(m => `${m.role === "user" ? "Student" : "Miron"}: ${String(m.text || "").trim()}`)
            .join("\n");
          text += `[EARLIER IN THIS QUIZ REVIEW]\n${compactHistory}\n\n`;
        }
        text += `[STUDENT FOLLOW-UP QUESTION]: ${question}\nCall focus_quiz_step(questionId, optionId, continueTour=false) on the relevant choice/question if applicable and explain thoroughly in Amharic.`;

        return { mode: "answer", text, resetAudio: true };
      }

      if (parsed.action === "qa_handover") {
        const mode = parsed.mode === "SPEAK_ONLY" ? "SPEAK_ONLY" : "BEAT";
        const beat = parsed.beat || 1;
        const drawnNodeId = (parsed.drawnNodeId || "").trim();
        const coveredSteps = Array.isArray(parsed.coveredSteps) ? parsed.coveredSteps : [];
        const missedQuestions = Array.isArray(parsed.missedQuestions) ? parsed.missedQuestions : [];
        const history = Array.isArray(parsed.history) ? parsed.history : [];

        let text = "";
        if (!qaHasStarted && missedQuestions.length > 0) {
          text += `[MISSED QUESTIONS TO REVIEW]\n${formatMissedQuestionsForPrompt(missedQuestions)}\n\n`;
        }
        if (history.length > 0) {
          const compactHistory = history
            .slice(-6)
            .map(m => `${m.role === "user" ? "Student" : "Miron"}: ${String(m.text || "").trim()}`)
            .join("\n");
          text += `[EARLIER IN THIS QUIZ REVIEW]\n${compactHistory}\n\n`;
        }
        qaHasStarted = true;

        if (mode === "SPEAK_ONLY" && drawnNodeId) {
          text += `[HANDOVER_SPEAK_ONLY | Beat #${beat}]
Step "${drawnNodeId}" is ALREADY highlighted on screen. Do NOT call tools this turn. Immediately SPEAK ALOUD explaining ONLY that step in Amharic, then end your turn.`;
        } else {
          text += `[HANDOVER_CONTINUE | Beat #${beat}]
Steps already covered: [${coveredSteps.join(", ") || "none"}].
Call focus_quiz_step on the next unexplained choice (or finish_quiz_review if done) and SPEAK ALOUD in Amharic.`;
        }

        return { mode: "answer", text, resetAudio: false };
      }

      return null;
    }
  };
}