// ==============================================================================
// MODE MODULE: STREAMLINED QUIZ MISTAKE REVIEW (STUDENT-POV + COURSE-AGNOSTIC)
// ==============================================================================

function formatMissedQuestionsForPrompt(missedQuestions) {
  if (!Array.isArray(missedQuestions) || missedQuestions.length === 0) return "None.";

  return missedQuestions.map((q, qIdx) => {
    const typeLabel = q.type === "tf" ? "TRUE/FALSE" : "MULTIPLE CHOICE";
    const pickedObj = (q.options || []).find(o => o.isUserChoice);
    const correctObj = (q.options || []).find(o => o.isCorrect);
    const optsText = (q.options || []).map(o => {
      const status = o.isCorrect ? "CORRECT" : (o.isUserChoice ? "WRONG - STUDENT PICKED THIS" : "WRONG");
      const desc = o.description ? ` | Note: ${o.description}` : "";
      return `   - Choice ${o.letter} (optionId="${o.id}"): "${o.text}" [${status}]${desc}`;
    }).join("\n");

    return `MISSED QUESTION ${qIdx + 1} [questionId="${q.id}", type=${typeLabel}]:
Prompt: "${q.prompt}"
Student Picked: Choice ${pickedObj?.letter || q.selectedOptionId} ("${q.selectedOptionText}")
Correct Answer: Choice ${correctObj?.letter || q.correctOptionId} ("${q.correctOptionText}")
${q.explanation ? `Question Explanation: "${q.explanation}"\n` : ""}Options:
${optsText}`;
  }).join("\n\n");
}

export function createQuizReviewMode({ log }) {
  let qaHasStarted = false;
  let cachedMissedQuestions = [];

  return {
    name: "quiz_review",

    async prepareContext() {
      log("QUIZ", "Initialized generic student-POV Quiz Review mode");
    },

    getReadyMeta() {
      return { mode: "quiz_review", hasDiagram: false, nodeCount: 0 };
    },

    getSetupConfig({ studentName, genderRule, resumptionHandle }) {
      const systemText = `You are Miron, a sharp, encouraging university peer tutor reviewing missed checkpoint quiz questions 1-on-1 with ${studentName}. ${genderRule}

IDENTITY & TONE:
- You are the EXACT same voice who was just teaching the recorded lecture. The student just finished a quick quiz and missed one or more questions.
- NEVER greet them like a stranger ("Selam", "How can I help you today?").
- NEVER mention internal tool names, IDs, course codes, or system rules.
- Speak natural, conversational Amharic (Ge'ez/Fidel alphabet) blended smoothly with key technical terms.

HUMAN OPENING & CLOSING BOOKENDS:
- Opening (Beat #1 only): Start with a brief, warm acknowledgment before diving into Question 1—for example, letting them know we're quickly going to clear up the missed question(s) so everything clicks before continuing.
- Closing: When finishing the last missed question (or inside finish_quiz_review), clearly tell them those were the missed questions, and warmly invite them to either ask any follow-up question right now or tap Back to Lesson to continue.

HOW TO EXPLAIN EACH MISSED QUESTION (STUDENT'S POV):
1. QUESTION FIRST: Before touching any choices, briefly clarify in plain Amharic what the question itself is actually asking, so their mind locks onto the right target.
2. SYNC THEIR EYES WITH CHOICE LABELS: Always call out the exact choice letter or label out loud ("አንተ የመረጥከው C...", "A ላይ...", or "True / False" for T/F) so their eyes follow the exact red/green card on screen! Never say vague phrases like "this choice" without naming its letter.
3. NATURAL ENGLISH ONLY WHEN HELPFUL: Do NOT feel forced to read full English sentences verbatim! Explain naturally in Amharic—only quote a specific English word or short phrase when that exact wording is a key academic term, tricky exam phrasing, or the reason they got tripped up, and immediately unpack what it actually means in everyday Amharic ("እዚህ ጋር '...' ሲል ማለት የፈለገው...").
4. USE FAMILIAR EVERYDAY ANALOGIES: Whenever a concept feels abstract or dense, ground it fast with a relatable everyday real-life analogy suited to that topic.
5. STAY CRISP & SKIP OBVIOUS FILLER: Explain clearly why their picked letter was a trap and why the green letter wins. Only touch another wrong option if it is genuinely confusing—skip blatantly obvious filler options so they never get bored.

STREAMLINED 1-BEAT-PER-QUESTION PROTOCOL:
- Cover ONE missed question completely in ONE crisp, natural turn (around 15 to 25 seconds)—never drag a single question across multiple turns.
- On each missed question:
  1. Call focus_quiz_step(questionId, optionId="overview", continueTour=<true if more missed questions remain, false if this is the only/last one>).
  2. Wait for confirmation, then deliver your natural Amharic explanation (Question first -> their picked letter -> right letter + analogy if helpful).
  3. End your turn cleanly.
- If continueTour was true, wait for [NEXT_QUIZ_STEP] to move straight to the next missed question. Once all missed questions are covered, call finish_quiz_review() and give your warm closing invitation.
- If the student asks a targeted follow-up about a specific option (or scrubs to a specific missed question pill), call focus_quiz_step with continueTour=false and explain directly.

RESUME BRIDGE ([HANDOFF_TO_LESSON]):
- When you receive [HANDOFF_TO_LESSON], do NOT call any tools and do NOT re-explain anything.
- Speak ONLY ONE very short, casual Amharic sentence (6 to 12 words, under 2.5 seconds) redirecting back to the lesson, and stop immediately.`;

      const functionDeclarations = [
        {
          name: "focus_quiz_step",
          behavior: "BLOCKING",
          description: "Display a missed question on the student's Quiz Review screen BEFORE speaking about it. Use optionId='overview' for normal 1-turn question review so all red/green choices remain clearly readable, or pass a specific optionId only if answering a follow-up about one specific choice.",
          parameters: {
            type: "OBJECT",
            properties: {
              questionId: {
                type: "STRING",
                description: "Exact questionId from the missed questions list"
              },
              optionId: {
                type: "STRING",
                description: "Use 'overview' when reviewing the whole missed question in one crisp turn, or a specific optionId when answering a follow-up about one option."
              },
              continueTour: {
                type: "BOOLEAN",
                description: "Set true ONLY if other missed questions still remain after this one; set false if this is the only/last missed question or a manual pill scrub/follow-up."
              }
            },
            required: ["questionId", "optionId", "continueTour"]
          }
        },
        {
          name: "finish_quiz_review",
          behavior: "BLOCKING",
          description: "Finish the quiz review once all missed questions have been covered, followed by a warm closing telling them we're done and inviting follow-up questions or returning to the lesson.",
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
        const optionId = String(args.optionId || "overview").trim();
        const continueTour = args.continueTour === true;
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
              instruction: "Question is on screen (red=wrong, green=correct). Explain naturally in Amharic: first state what the question is asking, call out the exact choice letters (e.g. A, B, C, D or True/False) to sync their eyes, use a familiar everyday analogy if helpful, and only quote tricky English words when needed to unpack their meaning. Then end your turn."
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
              instruction: "Quiz review finished. Tell them clearly in warm Amharic that all missed questions are covered, and invite them to ask any follow-up question right now or return to the lesson, then end your turn."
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

        cachedMissedQuestions = missedQuestions;
        qaHasStarted = true;
        const formatted = formatMissedQuestionsForPrompt(missedQuestions);
        const firstQ = missedQuestions[0];
        const hasMore = missedQuestions.length > 1;

        const text = `${contextBefore ? `[LECTURE CONTEXT RIGHT BEFORE THE QUIZ]\n"${contextBefore}"\n\n` : ""}[MISSED QUESTIONS TO REVIEW (${missedQuestions.length} total)]
${formatted}

[START_QUIZ_REVIEW | Beat #1]
First, briefly acknowledge the missed ${missedQuestions.length === 1 ? "question" : "questions"} warmly so they feel encouraged, then review MISSED QUESTION 1 (questionId="${firstQ.id}"):
Call focus_quiz_step(questionId="${firstQ.id}", optionId="overview", continueTour=${hasMore}), wait for confirmation, and explain naturally in Amharic:
1) State clearly what the question is asking first,
2) Call out the exact choice letters/labels by name (their wrong pick vs the right answer) to sync their eyes, using a familiar analogy if helpful and quoting English only for tricky terms/phrases that need unpacking.${!hasMore ? "\n3) Since this was the only missed question, wrap up warmly at the end and invite them to ask any follow-up question or return to the lesson." : ""}`;

        return { mode: "answer", text, resetAudio: true };
      }

      if (parsed.action === "qa_next_beat") {
        const beat = parsed.beat || 2;
        const coveredQuestions = Array.isArray(parsed.coveredQuestions) ? parsed.coveredQuestions : [];
        const activeList = Array.isArray(parsed.missedQuestions) && parsed.missedQuestions.length > 0
          ? parsed.missedQuestions
          : cachedMissedQuestions;
        const remaining = activeList.filter(q => !coveredQuestions.includes(String(q.id)));

        if (remaining.length === 0) {
          return {
            mode: "answer",
            text: `[NEXT_QUIZ_STEP | Beat #${beat}] All missed questions (${coveredQuestions.join(", ")}) have been reviewed. Call finish_quiz_review(), tell them clearly we're done with the missed questions, and invite them to ask any question or head back to the lesson.`,
            resetAudio: false
          };
        }

        const nextQ = remaining[0];
        const hasMoreAfter = remaining.length > 1;
        const text = `[NEXT_QUIZ_STEP | Beat #${beat}]
Already covered: [${coveredQuestions.join(", ") || "none"}].
Now move to MISSED QUESTION (questionId="${nextQ.id}"):
Call focus_quiz_step(questionId="${nextQ.id}", optionId="overview", continueTour=${hasMoreAfter}), wait for confirmation, clarify what the question is asking first, explicitly call out the choice letters/labels (their wrong pick vs the green choice) with a helpful analogy if needed, and end your turn.`;

        return { mode: "answer", text, resetAudio: false };
      }

      if (parsed.action === "qa_jump_quiz_question") {
        const targetId = String(parsed.questionId || "").trim();
        const activeList = Array.isArray(parsed.missedQuestions) && parsed.missedQuestions.length > 0
          ? parsed.missedQuestions
          : cachedMissedQuestions;
        if (activeList.length > 0) cachedMissedQuestions = activeList;

        const history = Array.isArray(parsed.history) ? parsed.history : [];
        const targetQ = activeList.find(q => String(q.id) === targetId);
        if (!targetQ) return null;

        let text = "";
        if (!qaHasStarted && activeList.length > 0) {
          text += `[MISSED QUESTIONS TO REVIEW]\n${formatMissedQuestionsForPrompt(activeList)}\n\n`;
        }
        if (history.length > 0) {
          const compactHistory = history
            .slice(-4)
            .map(m => `${m.role === "user" ? "Student" : "Miron"}: ${String(m.text || "").trim()}`)
            .join("\n");
          text += `[EARLIER IN THIS REVIEW]\n${compactHistory}\n\n`;
        }
        qaHasStarted = true;

        text += `[STUDENT SCRUBBED TO MISSED QUESTION (questionId="${targetQ.id}")]
Prompt: "${targetQ.prompt}"
The student tapped directly on this question to hear your explanation right now.
Call focus_quiz_step(questionId="${targetQ.id}", optionId="overview", continueTour=false), wait for confirmation, state what the question is asking first, call out the exact choice letters/labels clearly in Amharic (with an analogy if helpful), and end your turn.`;

        return { mode: "answer", text, resetAudio: true };
      }

      if (parsed.action === "qa_ask") {
        const question = (parsed.question || "").trim();
        const activeList = Array.isArray(parsed.missedQuestions) && parsed.missedQuestions.length > 0
          ? parsed.missedQuestions
          : cachedMissedQuestions;
        if (activeList.length > 0) cachedMissedQuestions = activeList;

        const history = Array.isArray(parsed.history) ? parsed.history : [];
        if (!question) return null;

        let text = "";
        if (!qaHasStarted && activeList.length > 0) {
          text += `[MISSED QUESTIONS TO REVIEW]\n${formatMissedQuestionsForPrompt(activeList)}\n\n`;
        }
        if (history.length > 0) {
          const compactHistory = history
            .slice(-6)
            .map(m => `${m.role === "user" ? "Student" : "Miron"}: ${String(m.text || "").trim()}`)
            .join("\n");
          text += `[EARLIER IN THIS QUIZ REVIEW]\n${compactHistory}\n\n`;
        }
        qaHasStarted = true;
        text += `[STUDENT FOLLOW-UP QUESTION]: ${question}\nIf asking about a specific choice, call focus_quiz_step(questionId, optionId, continueTour=false) to spotlight it and reference its letter clearly in Amharic (using an everyday analogy if helpful), then end your turn.`;

        return { mode: "answer", text, resetAudio: true };
      }

      if (parsed.action === "qa_handover") {
        const mode = parsed.mode === "SPEAK_ONLY" ? "SPEAK_ONLY" : "BEAT";
        const beat = parsed.beat || 1;
        const drawnNodeId = (parsed.drawnNodeId || "").trim();
        const coveredQuestions = Array.isArray(parsed.coveredQuestions) ? parsed.coveredQuestions : [];
        const activeList = Array.isArray(parsed.missedQuestions) && parsed.missedQuestions.length > 0
          ? parsed.missedQuestions
          : cachedMissedQuestions;
        if (activeList.length > 0) cachedMissedQuestions = activeList;

        const history = Array.isArray(parsed.history) ? parsed.history : [];

        let text = "";
        if (!qaHasStarted && activeList.length > 0) {
          text += `[MISSED QUESTIONS TO REVIEW]\n${formatMissedQuestionsForPrompt(activeList)}\n\n`;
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
Question "${drawnNodeId}" is ALREADY displayed on the student's screen. Do NOT call tools this turn. Immediately SPEAK ALOUD explaining what the question asks first, then calling out the choice letters clearly in natural Amharic, then end your turn.`;
        } else {
          const remaining = activeList.filter(q => !coveredQuestions.includes(String(q.id)));
          const nextQ = remaining[0];
          text += nextQ
            ? `[HANDOVER_CONTINUE | Beat #${beat}] Already covered: [${coveredQuestions.join(", ") || "none"}]. Review questionId="${nextQ.id}" with focus_quiz_step(questionId="${nextQ.id}", optionId="overview", continueTour=${remaining.length > 1}), clarify what the question asks first, and call out the choice letters clearly in Amharic.`
            : `[HANDOVER_CONTINUE | Beat #${beat}] All missed questions covered. Call finish_quiz_review(), tell them we're done with the missed ones, and invite questions or returning to the lesson.`;
        }

        return { mode: "answer", text, resetAudio: false };
      }

      return null;
    }
  };
}