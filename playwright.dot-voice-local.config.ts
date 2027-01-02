import configuration from "./playwright.remote-voice.config";
export default {...configuration, projects:[{name:"chrome-local",use:{...configuration.projects![0].use,channel:"chrome"}}]};
