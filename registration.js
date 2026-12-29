import {createHash} from 'node:crypto'

// Use the same ID namespace as legacy accounts. The primary key decides collisions.
export function registrationUsername({id,username,backup}){
 if(!backup||typeof username!=='string'||!/^[A-Za-z0-9_]{3,32}$/.test(username))return false
 return id===createHash('sha256').update('brokestudent-v1/'+username.toLowerCase()).digest('hex')
}
