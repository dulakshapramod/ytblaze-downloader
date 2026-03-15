const express = require("express");
const ytdl = require("@distube/ytdl-core");
const cors = require("cors");
const path = require("path");

const app = express();

app.use(cors());
app.use(express.static(__dirname));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.get("/api/download", async (req, res) => {
  try {
    const url = req.query.url;
    const format = req.query.format || "video";
    
    if (!ytdl.validateURL(url)) {
      return res.status(400).json({ error: "Invalid YouTube URL" });
    }

    let ytdlOptions = {};
    let ext = "mp4";

    if (format === "audio") {
      ytdlOptions = { filter: "audioonly", quality: "highestaudio" };
      ext = "mp3";
    } else {
      ytdlOptions = { filter: "audioandvideo", quality: "highest" };
      ext = "mp4";
    }

    const fs = require('fs');
    let agent;
    const cookiesFile = path.join(__dirname, "cookies.json");
    if (fs.existsSync(cookiesFile)) {
      const cookies = JSON.parse(fs.readFileSync(cookiesFile, "utf-8"));
      agent = ytdl.createAgent(cookies);
      ytdlOptions.agent = agent;
    }

    let info;
    if (agent) {
       info = await ytdl.getInfo(url, { agent });
    } else {
       info = await ytdl.getInfo(url);
    }

    const title = info.videoDetails.title.replace(/[^\w\s]/gi, ''); // remove special characters from title
    
    res.header("Content-Disposition", `attachment; filename="${title}.${ext}"`);

    ytdl(url, ytdlOptions).pipe(res);

  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to process video: " + error.message });
  }
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`Node.js Server running on http://localhost:${PORT}`);
});
