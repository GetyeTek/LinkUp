// =============================================================================
// TEMPORARY BUILDING-PHASE FIXTURES
// Delete this file and remove the temp bar in MathVisualizer.jsx once backend
// JSON delivery is wired up.
// =============================================================================

export const TEMP_TEST_PRESETS = [
  {
    key: 'nested_expr',
    label: '3(2x - 5)² - 7(x + 4)',
    data: {
      title: '3(2x - 5)² - 7(x + 4) ን ማቃለል',
      goal: "'Explain how' ን ስትነካ ያንን ክፍል ብቻ ወደ ጎን ነቅሎ ያሳያል፤ ስትጨርስም የመጣበትን መስመር አገናኝቶ ያስቀምጣል።",
      beats: [
        {
          label: 'መነሻ ጥያቄ',
          say: 'ጥያቄው 3 ሲባዛ (2x ሲቀነስ 5) ስኩዌር ሲቀነስ 7 ሲባዛ (x ሲደመር 4) ይላል።',
          tokens: [
            { id: 'c3', text: '3' },
            { type: 'paren', id: 'p_sq', exp: '2', inner: [{ id: 'p_in1', text: '2x - 5' }] },
            { id: 'c7', text: '- 7' },
            { type: 'paren', id: 'p_lin', inner: [{ id: 'p_in2', text: 'x + 4' }] }
          ]
        },
        {
          summaryLabel: 'ዘርጋ • ቅንፉን አስወግድ',
          frames: [
            {
              label: '(a - b)² = a² - 2ab + b² በመጠቀም ዘርጋ',
              highlightPrev: ['p_sq'],
              say: 'መጀመሪያ (2x - 5)² ን በቀመሩ ስንዘረጋ (4x² - 20x + 25) ይሆናል። ቀሪው ሳይነካ ይቆያል።',
              detail: {
                title: '(2x - 5)²',
                beats: [
                  {
                    label: 'መነሻ ክፍል',
                    say: 'እዚህ ላይ (2x - 5)² ን ብቻ ለብቻ እንስራው።',
                    tokens: [{ type: 'paren', id: 'd_psq', exp: '2', inner: [{ id: 'd_in', text: '2x - 5' }] }]
                  },
                  {
                    label: '(a - b)² = a² - 2ab + b² በመጠቀም ዘርጋ',
                    highlightPrev: ['d_psq'],
                    say: 'a = 2x እና b = 5 ስለሆነ (2x)² - 2 × 2x × 5 + 5² ብለን እንጽፈዋለን።',
                    tokens: [
                      { type: 'paren', id: 'd_2x', exp: '2', accent: true, role: 'new', inner: [{ id: 'd_2x_i', text: '2x' }] },
                      { id: 'd_mid', text: '- 2 × 2x × 5', accent: true, role: 'new' },
                      { id: 'd_5sq', text: '+ 5', exp: '2', accent: true, role: 'new' }
                    ]
                  },
                  {
                    summaryLabel: 'አሻሽለህ ጻፍ • አባዛ • አስላ',
                    frames: [
                      {
                        label: '(2x)² = 4x² (እያንዳንዱን ፋክተር በሃይል ከፍ አድርግ)',
                        highlightPrev: ['d_2x'],
                        say: '(2x)² ማለት 2² ሲባዛ x² ስለሆነ 4x² ይሆናል።',
                        detail: {
                          title: '(2x)²',
                          beats: [
                            {
                              label: 'መነሻ',
                              say: '(2x)² ን እንመልከት።',
                              tokens: [{ type: 'paren', id: 'g_2x', exp: '2', inner: [{ id: 'g_2x_i', text: '2x' }] }]
                            },
                            {
                              label: 'ሃይሉን ለ 2 እና ለ x አከፋፍል',
                              highlightPrev: ['g_2x'],
                              say: '2² = 4 እና x² ስለሚሆኑ ውጤቱ 4x² ይሰጣል።',
                              tokens: [
                                { id: 'g_2sq', text: '2', exp: '2', accent: true, role: 'new' },
                                { id: 'g_xsq', text: 'x', exp: '2', accent: true, role: 'new' }
                              ]
                            },
                            {
                              label: '2² ን አስላ',
                              highlightPrev: ['g_2sq'],
                              say: '2 ሲባዛ 2 = 4፣ ስለዚህ 4x² ይሆናል።',
                              tokens: [{ id: 'g_4', text: '4', accent: true, role: 'new' }, { id: 'g_xsq', text: 'x', exp: '2' }]
                            }
                          ]
                        },
                        tokens: [
                          { id: 'd_4x2', text: '4x', exp: '2', accent: true, role: 'new' },
                          { id: 'd_mid', text: '- 2 × 2x × 5' },
                          { id: 'd_5sq', text: '+ 5', exp: '2' }
                        ]
                      },
                      {
                        label: '- 2 × 2x × 5 = - 20x (አባዛ)',
                        highlightPrev: ['d_mid'],
                        say: '2 ሲባዛ 2 ሲባዛ 5 = 20 ስለሆነ -20x ይሆናል።',
                        tokens: [
                          { id: 'd_4x2', text: '4x', exp: '2' },
                          { id: 'd_20x', text: '- 20x', accent: true, role: 'new' },
                          { id: 'd_5sq', text: '+ 5', exp: '2' }
                        ]
                      },
                      {
                        label: '5² = 25 (አስላ)',
                        highlightPrev: ['d_5sq'],
                        say: '5 ሲባዛ 5 = 25 ስለሆነ 4x² - 20x + 25 አገኘን!',
                        tokens: [
                          { id: 'd_4x2', text: '4x', exp: '2' },
                          { id: 'd_20x', text: '- 20x' },
                          { id: 'd_25', text: '+ 25', accent: true, role: 'new' }
                        ]
                      }
                    ]
                  }
                ]
              },
              tokens: [
                { id: 'c3', text: '3' },
                { type: 'paren', id: 'p_exp', accent: true, role: 'new', inner: [{ id: 'e_1', text: '4x', exp: '2' }, { id: 'e_2', text: '- 20x + 25' }] },
                { id: 'c7', text: '- 7' },
                { type: 'paren', id: 'p_lin', inner: [{ id: 'p_in2', text: 'x + 4' }] }
              ]
            },
            {
              label: '-7 ን በቅንፉ ውስጥ አሰራጭ (-7(x + 4))',
              highlightPrev: ['c7', 'p_lin'],
              say: 'ቀጥሎ በዚሁ ደረጃ -7 ን በ (x + 4) ውስጥ ስናባዛ -7x - 28 ይሆናል።',
              detail: {
                title: '-7(x + 4)',
                beats: [
                  {
                    label: 'መነሻ ክፍል',
                    say: '-7(x + 4) ን ብቻ ለብቻ እንስራው።',
                    tokens: [{ id: 's_7', text: '- 7' }, { type: 'paren', id: 's_p', inner: [{ id: 's_x', text: 'x' }, { id: 's_4', text: '+ 4' }] }]
                  },
                  {
                    label: '-7 ን ለ x እና ለ 4 አባዛ',
                    highlightPrev: ['s_7', 's_p'],
                    say: '-7 ሲባዛ x = -7x እና -7 ሲባዛ 4 = -28 ይሆናል።',
                    tokens: [{ id: 's_7x', text: '- 7x', accent: true, role: 'new' }, { id: 's_28', text: '- 28', accent: true, role: 'new' }]
                  }
                ]
              },
              tokens: [
                { id: 'c3', text: '3' },
                { type: 'paren', id: 'p_exp', inner: [{ id: 'e_1', text: '4x', exp: '2' }, { id: 'e_2', text: '- 20x + 25' }] },
                { id: 't7x', text: '- 7x', accent: true, role: 'new' },
                { id: 't28', text: '- 28', accent: true, role: 'new' }
              ]
            }
          ]
        },
        {
          label: '3 ን በቅንፉ ውስጥ አሰራጭ (Distribute 3)',
          highlightPrev: ['c3', 'p_exp'],
          say: 'አሁን 3 ን በ (4x² - 20x + 25) ውስጥ ስናባዛ 12x² - 60x + 75 እናገኛለን።',
          tokens: [
            { id: 't12x2', text: '12x', exp: '2', accent: true, role: 'new' },
            { id: 't60x', text: '- 60x', accent: true, role: 'new' },
            { id: 't75', text: '+ 75', accent: true, role: 'new' },
            { id: 't7x', text: '- 7x' },
            { id: 't28', text: '- 28' }
          ]
        },
        {
          label: 'ተመሳሳይ ቃላትን ሰብስብ (-60x እና -7x)',
          highlightPrev: ['t60x', 't7x'],
          say: '-60x እና -7x ተመሳሳይ ስለሆኑ ሲሰበሰቡ -67x ይሆናሉ።',
          tokens: [
            { id: 't12x2', text: '12x', exp: '2' },
            { id: 't67x', text: '- 67x', accent: true, role: 'new' },
            { id: 't75', text: '+ 75' },
            { id: 't28', text: '- 28' }
          ]
        },
        {
          label: 'ቁጥሮቹን አቀናንስ (+75 - 28) → መልስ',
          isSolution: true,
          highlightPrev: ['t75', 't28'],
          say: 'ከ75 ላይ 28 ስንቀንስ +47 ስለሚቀር የመጨረሻ መልሳችን 12x² - 67x + 47 ይሆናል!',
          tokens: [
            {
              type: 'box',
              id: 'pmBox',
              inner: [
                { id: 't12x2', text: '12x', exp: '2' },
                { id: 't67x', text: '- 67x' },
                { id: 't47', text: '+ 47', accent: true, role: 'new' }
              ]
            }
          ]
        }
      ]
    }
  },
  {
    key: 'linear_eq',
    label: '2x + 5 = 15',
    data: {
      title: '2x + 5 = 15 ን መፍታት',
      goal: 'የ x ን ዋጋ ለማግኘት ቁጥሮቹን ወደ አንድ ጎን አሸጋግረን x ን ብቻውን እናስቀራለን።',
      beats: [
        {
          label: 'መነሻ ጥያቄ',
          say: 'ጥያቄው 2x ሲደመር 5 እኩል ይሆናል 15 ይላል።',
          tokens: [{ type: 'tight', items: [{ id: 't2', text: '2' }, { id: 'tx', text: 'x' }] }, { id: 't5', text: '+ 5' }, { id: 'teq', text: '=' }, { id: 't15', text: '15' }]
        },
        {
          label: '+5 ን ወደ ቀኝ አሸጋግር',
          highlightPrev: ['t5'],
          say: '+5 ወደ ቀኝ ሲሸጋገር ምልክቱ ተቀይሮ -5 ይሆናል።',
          tokens: [{ type: 'tight', items: [{ id: 't2', text: '2' }, { id: 'tx', text: 'x' }] }, { id: 'teq', text: '=' }, { id: 't15', text: '15' }, { id: 't5', text: '- 5', role: 'move', accent: true }]
        },
        {
          label: '15 - 5 ን አቀናንስ',
          highlightPrev: ['t15', 't5'],
          say: 'ከ15 ላይ 5 ስንቀንስ 10 እናገኛለን።',
          tokens: [{ type: 'tight', items: [{ id: 't2', text: '2' }, { id: 'tx', text: 'x' }] }, { id: 'teq', text: '=' }, { id: 't10', text: '10', role: 'new', accent: true }]
        },
        {
          type: 'checkpoint',
          question: '2x = 10 ከሆነ፣ የ x ዋጋ ስንት ነው?',
          expected: ['5', 'x=5', 'x = 5'],
          hint: '10 ን ለ 2 አካፍለው!',
          say: 'እስቲ አንተ ሞክረው! 2x እኩል ይሆናል 10 ከሆነ፣ x ስንት ይሆናል?'
        },
        {
          label: 'ሁለቱንም ጎን ለ 2 አካፍል',
          highlightPrev: ['t2', 't10'],
          say: 'ሁለቱንም ጎን ለ 2 ስናካፍል 2 እና 2 ይጣፋሉ።',
          tokens: [
            { type: 'frac', id: 'fracL', num: [{ id: 't2', text: '2', cut: true }, { id: 'tx', text: 'x' }], den: [{ id: 't2d', text: '2', cut: true, role: 'new', accent: true }] },
            { id: 'teq', text: '=' },
            { type: 'frac', id: 'fracR', num: [{ id: 't10', text: '10' }], den: [{ id: 't2r', text: '2', role: 'new', accent: true }] }
          ]
        },
        {
          label: 'መልስ (Solution)',
          isSolution: true,
          highlightPrev: ['fracR'],
          say: '10 ለ 2 ሲካፈል 5 ስለሚሰጥ፣ መልሳችን x = 5 ነው!',
          tokens: [{ type: 'box', id: 'ansBox', inner: [{ id: 'tx', text: 'x' }, { id: 'teq', text: '=' }, { id: 'tans', text: '5', role: 'new', accent: true }] }]
        }
      ]
    }
  },
  {
    key: 'fraction',
    label: '6x / 4',
    data: {
      title: 'ክፍልፋይ ማቃለል (6x / 4)',
      goal: 'የላይኛውን እና የታችኛውን ቁጥር በጋራ አካፋይ በመሰረዝ ማቃለል።',
      beats: [
        {
          label: 'መነሻ ክፍልፋይ',
          say: '6x ሲካፈል ለ 4 ተሰጥቶናል።',
          tokens: [{ type: 'frac', id: 'fr1', num: [{ id: 'f6', text: '6' }, { id: 'fx', text: 'x' }], den: [{ id: 'f4', text: '4' }] }]
        },
        {
          label: '6 እና 4 ን በ 2 ሰርዝ',
          highlightPrev: ['f6', 'f4'],
          say: '6 ን በ 2 ስንሰርዝ 3 ይቀራል፤ 4 ንም በ 2 ስንሰርዝ 2 ይቀራል።',
          tokens: [{ type: 'frac', id: 'fr2', num: [{ id: 'f6', text: '6', cut: true, replaceWith: '3' }, { id: 'fx', text: 'x' }], den: [{ id: 'f4', text: '4', cut: true, replaceWith: '2' }] }]
        },
        {
          label: 'መልስ (Solution)',
          isSolution: true,
          say: 'መልሳችን 3x ሲካፈል ለ 2 ይሆናል!',
          tokens: [{ type: 'box', id: 'frBox', inner: [{ type: 'frac', id: 'fr3', num: [{ id: 'f3n', text: '3', role: 'new', accent: true }, { id: 'fx', text: 'x' }], den: [{ id: 'f2d', text: '2', role: 'new', accent: true }] }] }]
        }
      ]
    }
  }
];