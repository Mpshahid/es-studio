// The office: who works here, in what order, and the steps each one takes.
export const STAGES = [
  { id: 'scout', name: 'Trend scout', job: 'Finds topics people are searching for, inside your categories.',
    steps: ['Scanning trending searches', 'Matching your categories', 'Checking existing videos', 'Writing the topic pitch'], makes: 'Topic pitch' },
  { id: 'topicGate', gate: true, name: 'Your topic check', short: 'Topic' },
  { id: 'research', name: 'Researcher', job: 'Collects facts and sources, then writes the script.',
    steps: ['Reading sources', 'Cross-checking each claim', 'Outlining the story', 'Writing the script'], makes: 'Script with sources' },
  { id: 'assets', name: 'Asset collector', job: 'Records the narration and gathers pictures and 3D models with a clear licence.',
    steps: ['Searching free libraries', 'Checking every licence', 'Downloading 3D models', 'Sorting the video folder'], makes: 'Asset folder' },
  { id: 'edit', name: 'Editor', job: 'Turns the script and assets into a finished video.',
    steps: ['Recording the voiceover', 'Placing the scenes', 'Adding captions and music', 'Rendering both formats'], makes: 'Finished cut' },
  { id: 'review', name: 'Reviewer', job: 'Checks facts, picture, sound and captions before you see it.',
    steps: ['Fact-checking the script', 'Checking the frames', 'Checking the captions', 'Second full pass'], makes: 'Review report' },
  { id: 'videoGate', gate: true, name: 'Your video check', short: 'Video' },
  { id: 'publish', name: 'Publisher', job: 'Fills in the upload pages, asks you, then publishes.',
    steps: ['Filling in the YouTube page', 'Filling in the Instagram page', 'Publishing both posts', 'Checking both links'], makes: 'Live links' },
  { id: 'analyse', name: 'Analyst', job: 'Watches views, likes and comments, and explains them.',
    steps: ['Collecting views and likes', 'Finding where viewers left', 'Reading the comments', 'Comparing with past videos'], makes: 'Results report' },
  { id: 'manage', name: 'Manager', job: 'Keeps the team moving and passes lessons to the trend scout.',
    steps: ['Reading the results report', 'Choosing the main lesson', 'Briefing the trend scout'], makes: 'Lesson for next time' },
  // Works beside the line of videos, not in it.
  { id: 'tech', support: true, name: 'Technician', job: 'Watches every connection and repairs what breaks, so a video can carry on.',
    steps: ['Spotting the problem', 'Finding the cause', 'Fixing it', 'Checking that it holds'], makes: 'Working connection' },
];
export const FLOW = STAGES.filter(s => !s.support); // the ten steps a video goes through
export const CONNECTIONS = [
  { id: 'youtube', name: 'YouTube', use: 'Uploads, views and comments', ms: 142 }, { id: 'instagram', name: 'Instagram', use: 'Uploads, views and comments', ms: 168 },
  { id: 'trends', name: 'Search trends', use: 'Finding topics', ms: 210 }, { id: 'library', name: 'Asset libraries', use: 'Images, 3D models and music', ms: 187 },
  { id: 'ai', name: 'AI models', use: 'Every agent thinks with these', ms: 95 }, { id: 'render', name: 'Video renderer', use: 'Runs on this PC', ms: 12 },
];
// What can break, and which step of which room it stops. user: only you can do the last part.
export const FAULTS = [
  { id: 'upload', conn: 'youtube', room: 'publish', step: 0, title: 'YouTube upload stopped at {n}%', cause: 'The internet connection dropped for a moment.', fix: 'Carry on from the last part that arrived.' },
  { id: 'login', conn: 'youtube', room: 'publish', step: 0, user: true, title: 'YouTube sign-in expired', cause: 'YouTube asks for a new sign-in from time to time.', fix: 'Use the new sign-in and carry on with the upload.' },
  { id: 'process', conn: 'instagram', room: 'publish', step: 1, title: 'Instagram is stuck processing', cause: 'Instagram stopped halfway through its own processing.', fix: 'Send the same video again and make sure it is not posted twice.' },
  { id: 'busy', conn: 'trends', room: 'scout', step: 0, title: 'Search trends stopped answering', cause: 'Too many questions in a short time.', fix: 'Wait a little, then ask less often.' },
  { id: 'model', conn: 'library', room: 'assets', step: 2, title: 'A 3D model download broke off', cause: 'The file arrived incomplete.', fix: 'Download it again and compare the file size.' },
  { id: 'memory', conn: 'render', room: 'edit', step: 3, title: 'Rendering ran out of memory', cause: 'The scene was too heavy to render in one go.', fix: 'Render it in shorter parts and join them.' },
];
export const stageIndex = id => STAGES.findIndex(s => s.id === id);

export const CATEGORIES = [
  { name: 'Technology', level: 3 }, { name: 'History', level: 0 }, { name: 'Science', level: 0 }, { name: 'How things work', level: 0 },
];
export const LEVELS = [['Off', 0], ['Low', 1], ['Medium', 2], ['High', 4]];

const t = (cat, title, hook, why, ...beats) => ({ cat, title, hook, why, beats });
export const TOPICS = [
  t('Technology', 'How undersea cables carry the internet', 'The cloud is mostly at the bottom of the sea.', 'Searches are rising and most existing videos are long.', 'Your message does not go to space.', 'It runs through glass on the sea floor.', 'Light carries it through each fibre.', 'Repeaters boost the light along the way.', 'Ships go out to fix the breaks.'),
  t('Technology', 'Why lithium batteries catch fire', 'One tiny gap is all that keeps your phone safe.', 'A safety question people search all year round.', 'Two layers sit almost touching.', 'A thin separator keeps them apart.', 'Damage lets them meet.', 'Heat then feeds more heat.', 'That is why you never puncture one.'),
  t('Technology', 'How GPS knows where you are', 'Your phone finds itself by listening to clocks.', 'Easy to show in 3D and useful to everyone.', 'Satellites broadcast the time.', 'Your phone hears each one slightly late.', 'Each delay is a distance.', 'Four distances give one position.', 'Every map pin starts with a clock.'),
  t('Technology', 'How noise-cancelling headphones make silence', 'They beat noise by making more of it.', 'Steady interest around gift season.', 'Sound is a wave of pressure.', 'A microphone hears the noise first.', 'The speaker plays the opposite wave.', 'The two waves cancel out.', 'Steady hums vanish best.'),
  t('Technology', 'Why QR codes still work when torn', 'You can damage a QR code and it still scans.', 'Short, visual and simple to demonstrate.', 'Three squares show which way is up.', 'The rest is your data.', 'Plus spare data for repairs.', 'Lost squares get worked out again.', 'That is why logos fit in the middle.'),
  t('Technology', 'How touchscreens feel your finger', 'Your screen does not feel pressure at all.', 'Everyday object, surprising answer.', 'Glass hides a grid of electrodes.', 'Your finger disturbs the field.', 'The grid finds the exact spot.', 'Most gloves block the effect.', 'So the screen senses you, not your push.'),
  t('History', 'How the Antikythera mechanism tracked the sky', 'The ancient Greeks built a computer of gears.', 'A strong mystery with 3D models to show.', 'Divers found a lump of bronze.', 'Inside it were gears.', 'Turning them moved the Sun and Moon.', 'It could predict eclipses.', 'Parts of it are still debated.'),
  t('History', 'How Roman concrete lasts so long', 'Some Roman harbours outlived modern ones.', 'History and engineering viewers overlap here.', 'Romans mixed lime and volcanic ash.', 'Seawater reacts with the mix.', 'New crystals grow inside.', 'Small cracks can fill themselves.', 'Engineers are studying it again.'),
  t('Science', 'Why the sky turns red at sunset', 'Sunset is blue light going missing.', 'Evergreen question with beautiful footage.', 'Sunlight holds every colour.', 'Air scatters blue the most.', 'At sunset light crosses more air.', 'The blue is scattered away.', 'Red and orange reach you.'),
  t('How things work', 'How a lock knows your key', 'A lock is a row of tiny decisions.', 'Cutaway animations hold attention.', 'Pins of different lengths block the turn.', 'Your key lifts each one.', 'All of them line up at once.', 'Now the cylinder can turn.', 'One wrong cut and it stays shut.'),
];

export const ASSETS = [
  ['3D model, main object', 'CC BY', 'Credit goes in the description'], ['Six photographs', 'Public domain', 'Free to use'],
  ['Two background clips', 'CC0', 'Free to use'], ['Music track', 'CC BY', 'Credit goes in the description'], ['Diagram from a blog', 'No licence', 'Left out of the video'],
];
export const PAST = [
  { id: 'V03', title: 'What happens when you tap to pay', cat: 'Technology', yt: 8400, ig: 12100, likes: 1510, watched: 61, good: true, finding: 'The 3D cutaway kept people watching to the end.' },
  { id: 'V02', title: 'How e-ink screens hold a picture', cat: 'Technology', yt: 5200, ig: 3900, likes: 640, watched: 48, good: true, finding: 'Good questions in the comments. Worth a follow-up.' },
  { id: 'V01', title: 'A short history of the USB plug', cat: 'Technology', yt: 2100, ig: 1300, likes: 170, watched: 29, good: false, finding: 'Many left in the first 8 seconds. The opening was too slow.' },
];

// Quick guidance to start from: [kind, text]
export const GUIDE_IDEAS = {
  scout: [['do', 'Pick questions beginners ask'], ['do', 'Prefer topics that work in 3D'], ['avoid', 'Celebrity and gossip topics']],
  research: [['do', 'Use at least three sources per claim'], ['do', 'Explain it so a 12 year old understands'], ['avoid', 'Jargon without a simple example']],
  assets: [['do', 'Look for 3D models first'], ['avoid', 'Stock photos of people in offices'], ['avoid', 'Anything that needs paid credit']],
  edit: [['do', 'Show a moving visual in the first 3 seconds'], ['do', 'Keep each scene under 6 seconds'], ['avoid', 'Loud music under the voice']],
  review: [['do', 'Reject any caption over two lines'], ['do', 'Check every number twice'], ['avoid', 'Passing a video with an unclear claim']],
  publish: [['do', 'Write titles as a question'], ['do', 'Post at 6 in the evening'], ['avoid', 'More than five hashtags']],
  analyse: [['do', 'Compare the first 10 seconds of each video'], ['do', 'Tell me the top viewer question'], ['avoid', 'Judging a video before 48 hours']],
  tech: [['do', 'Try a failed upload three times'], ['do', 'Tell me when a fix takes over ten minutes'], ['avoid', 'Uploading the same video twice']],
  manage: [['do', 'Finish one video before starting another'], ['do', 'Send me one short summary a day'], ['avoid', 'More than two topics waiting for me']],
};
