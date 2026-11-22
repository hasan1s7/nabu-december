/* Shared browser validation for the existing server account contract.
 * Passwords are never trimmed, normalized, retained, or logged here. */
export function accountSession(value) {
 if(!value||typeof value!=='object'||!Object.hasOwn(value,'user')||typeof value.csrf!=='string'||
    (value.user===null?value.csrf!=='':!value.user||typeof value.user.id!=='string'||!value.user.id||value.user.id.length>128||!value.csrf))
  throw Object.assign(new Error('The account response could not be verified. Your current work was kept; check the connection and retry.'),{code:'NABU_INVALID_SESSION',status:503});
 return value;
}
export function accountInput(input, mode='login') {
 const {handle,password}=input||{};
 if(typeof handle!=='string'||!(/^[A-Za-z0-9_]{3,24}$/).test(handle))throw new Error('Use a handle of 3–24 letters (A–Z), numbers or underscores.');
 const length=typeof password==='string'?Array.from(password).length:0,min=mode==='login'?1:12;
 if(length<min||length>128)throw new Error(mode==='login'?'Enter your existing password (up to 128 characters).':'Choose a password of at least 12 characters, up to 128.');
 const body={handle,password};
 if(mode==='register'){
  const invite=input.invite??'';
  if(typeof invite!=='string'||Array.from(invite).length>128)throw new Error('The invitation code must be at most 128 characters.');
  body.invite=invite;
 }
 if(mode==='recover'){
  const code=input.code;
  if(typeof code!=='string'||Array.from(code).length<20||Array.from(code).length>128)throw new Error('Enter the recovery code saved for this account (20–128 characters).');
  body.code=code;
 }
 return body;
}
