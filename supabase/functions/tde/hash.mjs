const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
export const sha256 = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
export const newToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
// 같은 답변을 두 번 분석하지 않으려고 만드는 값
export const inputHash = answers => sha256(JSON.stringify(answers.map(a => [a.question_key, a.question, a.answer]).sort((x, y) => (x[0] < y[0] ? -1 : 1))));
