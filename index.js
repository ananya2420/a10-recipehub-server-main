const express = require('express');
const cors = require('cors');
require('dotenv').config();
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const { createRemoteJWKSet, jwtVerify } = require('jose-cjs');

const app = express();
const port = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());


const uri = process.env.MONGO_DB_URI;
const client = new MongoClient(uri, {
  serverApi: { version: ServerApiVersion.v1, strict: true, deprecationErrors: true }
});

const JWKS = createRemoteJWKSet(new URL("https://a10-recipehub-client.vercel.app/api/auth/jwks"));

const verifyToken = async (req, res, next) => {
    const authHeader = req.headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ')) return res.status(401).json({ message: "unauthorized" });
    const token = authHeader.split(' ')[1];
    try {
        const { payload } = await jwtVerify(token, JWKS);
        req.user = payload; 
        next();
    } catch (err) {
        return res.status(401).json({ message: "unauthorized - invalid token" });
    }
};

async function run() {
  try {
    // FIX 1: Connect to the database
    await client.connect();
    
    const database = client.db("recipehub_db");
    const recipeCollection = database.collection("recips");
    const userCollection = database.collection("users");

    app.get('/', (req, res) => res.send('RecipeHub Server is running!'));

    app.get("/admin/users", async (req, res) => {
        const users = await userCollection.find().toArray();
        res.send(users);
    });

    app.post('/foods', verifyToken, async (req, res) => {
        const result = await recipeCollection.insertOne(req.body);
        res.send(result);
    });

    app.get("/recips", async (req, res) => {
        const query = {};
        const { search, page, perPage } = req.query;
        if (search && search !== "undefined") {
            query.$or = [{ title: { $regex: search, $options: 'i' } }, { description: { $regex: search, $options: 'i' } }];
        }
        if (page) {
            const pageNum = parseInt(page) || 1;
            const limitNum = parseInt(perPage) || 10;
            const cursor = recipeCollection.find(query).skip((pageNum - 1) * limitNum).limit(limitNum);
            return res.send(await cursor.toArray());
        }
        let result = await recipeCollection.find(query).toArray();
        if (search && result.length === 0) result = await recipeCollection.find({}).toArray();
        res.send(result);
    });

    app.get("/recipe/:id", async (req, res) => {
        if (!ObjectId.isValid(req.params.id)) return res.status(400).send({ message: "Invalid ID" });
        const result = await recipeCollection.findOne({ _id: new ObjectId(req.params.id) });
        result ? res.send(result) : res.status(404).send({ message: "Recipe not found" });
    });

    // FIX 2: Move app.listen inside the try block
    app.listen(port, () => console.log(`Server is listening on port ${port}`));

  } catch (err) {
    console.error("Failed to connect to MongoDB:", err);
  }
}

run().catch(console.dir);