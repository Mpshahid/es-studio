# Nine Desks

A 3D office of AI agents that makes educational videos on your own PC. The agents find a topic, write the script, record the narration, build the pictures in 3D, edit the video and prepare the posts. You make the two big decisions: which topic, and whether the video is good enough.

![The office](docs/office.jpg)

## What it does

- **Nine agents, each with one job:** trend scout, researcher, asset collector, editor, reviewer, publisher, analyst, manager and technician.
- **Two stops for you:** nothing is made until you approve the topic, and nothing is posted until you approve the video.
- **Two formats:** a long video for YouTube and a separate short one for Shorts and Reels.
- **Runs on your PC:** the narrator, the 3D pictures and the final video are all made there. Only the thinking uses an online AI.
- **A record of all tokens:** see what every agent used, and set a limit for each video and each month.
- **Demo mode:** look around with sample data first. It needs no keys and sends nothing to an AI.

## What you need

- Windows 10 or 11, with a graphics card that can run 3D in the browser. Other systems are not tested.
- [Node.js](https://nodejs.org) 22 or newer, [Python](https://www.python.org) 3.11 to 3.13 and [FFmpeg](https://ffmpeg.org).
- About 3 GB of free space.
- Your own AI account, for Live mode. The AI company charges you for what the agents use.

You can install the three programs from a terminal:

```powershell
winget install OpenJS.NodeJS.LTS
winget install Python.Python.3.13
winget install Gyan.FFmpeg
```

## Start

1. Download this project (green **Code** button, then **Download ZIP**) and unpack it, or clone it with git.
2. Open **Set up**. It downloads the packages, the narrator's voice and the listener that times the captions. This takes a while, and you do it once.
3. Open **Start**. The office opens at http://localhost:4780.
4. Look around in **Demo**. When you are ready, open the settings, add your keys and switch to **Live**.

**Stop** ends the program. Closing the page does not.

## Keys

You add keys in the settings. They stay in `keys.local.json` on your PC and are only sent to the service they belong to.

| Key | Used for | Needed? |
|---|---|---|
| Anthropic or OpenAI | The agents' thinking | One of them, for Live mode |
| Buffer | Sending finished videos to YouTube and Instagram, and reading the results | Only if you want to post from the office |

Never share `keys.local.json`. The included `.gitignore` keeps it, your settings and your videos out of git.

## Make it yours

- **Your style:** the agents read `STYLE.md` before every job. Change any line to fit your channel.
- **Your name and logo:** change the name in `film/maps/brand.json` and replace `film/maps/mark.png` with your own square picture.
- **More 3D models:** add a `.glb` file to `library/assets` and describe it in `library/catalog.json`, like the ones already there.
- **Other folders:** the settings `ES_LIBRARY`, `ES_PYTHON`, `ES_VOICES`, `ES_VIDEOS` and `ES_WORKSHOP` of your PC point to other places. See `paths.js`.

## Good to know

- The narrator is an AI voice. YouTube and Instagram ask you to say so when you post.
- The agents can be wrong. Check the facts and the sources before you approve a video.
- Every video gets a list of credits. Keep it in your description.
- If something goes wrong, look in `studio.log`.

## Licence

The program is under the [MIT licence](LICENSE). The models, maps, fonts and voice come from others. See [CREDITS.md](CREDITS.md).

![The city around the office](docs/city.jpg)
