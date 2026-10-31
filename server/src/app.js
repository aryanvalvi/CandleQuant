const express = require('express')
const app = express()
require("dotenv").config()
const PORT = parseInt(process.env.PORT, 10) || 5000
const cors = require("cors")
const cookieParser = require("cookie-parser")

app.use(cors({
    origin: process.env.CORS_ORIGIN,
    credentials: true
}))
app.use(cookieParser())
app.use(express.json())
app.use(express.urlencoded({ extended: true }))

const strategyRoutes = require('./routes/strategyRoutes')
app.use('/api/strategies', strategyRoutes)

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`)
})