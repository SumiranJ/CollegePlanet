/**
 * A short list of the most-used passwords from public breach studies (lowercase).
 * Not complete: it catches the obvious choices. A production app would also check
 * the Have I Been Pwned "Pwned Passwords" range API (see docs/security.md).
 */
const LIST = `123456 123456789 12345678 1234567890 password password1 password123 password123! qwerty qwerty123
qwertyuiop 111111 123123 abc123 1q2w3e4r 1qaz2wsx iloveyou admin admin123 welcome welcome1 welcome123
letmein monkey dragon football baseball basketball sunshine princess shadow superman batman trustno1
master login passw0rd p@ssw0rd p@ssword starwars whatever freedom hello123 charlie michael jordan23
summer2024 summer2025 summer2026 winter2025 winter2026 spring2026 fall2026 autumn2026 changeme
changeme123 default secret secret123 zaq12wsx asdfghjkl asdf1234 1234qwer qwer1234 football1
iloveyou1 letmein123 student student123 student1 college college123 university school school123
myp@ssword mypassword computer internet samsung google123 chocolate cookie123 pokemon minecraft
fortnite liverpool chelsea arsenal yankees cowboys panthers hornets carolina northcarolina
qwerty1234 zxcvbnm zxcvbnm123 abcdef abcdefg abcd1234 aa123456 a1b2c3d4 000000 654321 987654321
11111111 12341234 112233 121212 696969 7777777 88888888 99999999 password! password1! welcome1!`;

export const COMMON_PASSWORDS: ReadonlySet<string> = new Set(LIST.split(/\s+/).filter(Boolean));
