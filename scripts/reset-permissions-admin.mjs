import { createPermissionStore } from './permission-store.mjs'

const password = process.argv[2] || 'aimi'
if (password.length === 0) throw new Error('密码不能为空。')
const store = createPermissionStore()
await store.resetPassword(password)
console.log(`跨组权限管理员密码已重置（配置文件：${store.path}）`)
