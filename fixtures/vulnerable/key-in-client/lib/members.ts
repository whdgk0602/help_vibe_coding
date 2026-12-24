import { db } from './db'

export const loadMembers = () => db.from('members').select()
