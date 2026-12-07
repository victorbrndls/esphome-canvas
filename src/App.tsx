import { useState } from 'react';
import { StartScreen } from './components/StartScreen';
import { CanvasEditor } from './components/editor/CanvasEditor';
import { saveProject } from './storage/projectStorage';
import { CanvasProject } from './types/project';

export function App() {
  const [activeProject, setActiveProject] = useState<CanvasProject | null>(null);

  if (!activeProject) {
    return <StartScreen onOpenProject={setActiveProject} />;
  }

  return (
    <CanvasEditor
      project={activeProject}
      onProjectChange={(nextProject) => {
        const saved = saveProject(nextProject);
        setActiveProject(saved);
      }}
      onBack={() => setActiveProject(null)}
    />
  );
}

export default App;
