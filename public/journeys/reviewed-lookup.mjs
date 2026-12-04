// Match only reviewed warning text and operator-supplied aliases, never the private document index.
const filler=new Set(['a','an','the','my','our','is','are','has','on','of','with','keeps','says','reports','shows','error','warning','fault'])
const words=text=>text.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]+/gu)||[]
const negatives=new Set(['not','no','never','without','isn','wasn','aren','doesn','isnt','wasnt','doesnt','don','didn','won','cannot','except','instead'])

function matches(query,phrase){
  const approved=words(phrase)
  if(!approved.length)return false
  // Negation changes the symptom. Only allow negation explicitly present in the reviewed wording.
  if(query.some(word=>negatives.has(word)&&!approved.includes(word)))return false
  const sentence=' '+query.join(' ')+' '
  if(sentence.includes(' '+approved.join(' ')+' '))return true
  // Reordering is allowed only for distinctive phrases, and every meaningful term must be present.
  const required=[...new Set(approved.filter(word=>!filler.has(word)))]
  return required.length>=3 && required.every(word=>query.includes(word))
}

export function matchingPlaybooks(books,description,model,firmware,{allowUnknownFirmware=false}={}){
  if(!description||!model)return []
  const models=[...description.matchAll(/\bt[ -]?(\d{2,3}(?:x|p)?)(?!\w)/gi)]
  if(models.some(m=>'T'+m[1].toUpperCase()!==model))return []
  const query=words(description)
  return books.filter(book=>book.model===model&&(book.firmware==='all'||book.firmware===firmware||(allowUnknownFirmware&&!firmware))&&
    [book.error,...(book.aliases||[])].some(phrase=>matches(query,phrase)))
}

export function validAliases(aliases){
  return aliases===undefined || (Array.isArray(aliases)&&aliases.length<=16&&aliases.every(
    value=>typeof value==='string'&&value.length<=240&&(words(value).filter(word=>!filler.has(word)).length>=2||/^(?=.*[a-z])(?=.*[0-9])[a-z0-9-]{3,}$/i.test(value))))
}
