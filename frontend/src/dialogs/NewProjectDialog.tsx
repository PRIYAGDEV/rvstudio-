import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon';
import { errorMessage, pickFolder, projectApi } from '../services/desktop';
import type { CreateProjectRequest, ProjectTemplate, ProjectType } from '../state/types';
import { Modal } from './Modal';

interface NewProjectDialogProps {
  onCreate: (request: CreateProjectRequest) => Promise<boolean>;
  onClose: () => void;
}

export function NewProjectDialog({ onCreate, onClose }: NewProjectDialogProps) {
  const [templates, setTemplates] = useState<ProjectTemplate[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [language, setLanguage] = useState('All');
  const [name, setName] = useState('');
  const [solutionName, setSolutionName] = useState('');
  const [solutionTouched, setSolutionTouched] = useState(false);
  const [location, setLocation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    projectApi.templates()
      .then((items) => {
        setTemplates(items);
        setSelectedId(items[0]?.id ?? '');
      })
      .catch((reason) => setError(errorMessage(reason)));
  }, []);

  const languages = useMemo(() => ['All', ...new Set(templates.map((template) => template.language))], [templates]);
  const filtered = templates.filter((template) => {
    const matchesLanguage = language === 'All' || template.language === language;
    const query = search.toLowerCase();
    return matchesLanguage && `${template.name} ${template.language} ${template.description}`.toLowerCase().includes(query);
  });
  const selected = templates.find((template) => template.id === selectedId) ?? filtered[0];

  const browse = async () => {
    try {
      const selectedLocation = await pickFolder('Project Location');
      if (selectedLocation) setLocation(selectedLocation);
    } catch (reason) {
      setError(errorMessage(reason));
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected) {
      setError('Select a project template.');
      return;
    }
    if (!name.trim() || !location || !(solutionTouched ? solutionName : name).trim()) {
      setError('Project name, solution name, and location are required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const created = await onCreate({
        name: name.trim(),
        solutionName: (solutionTouched ? solutionName : name).trim(),
        location,
        projectType: selected.projectType as ProjectType,
      });
      if (!created) setError('The project could not be created. See Output for details.');
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title="Create a new project"
      wide
      onClose={onClose}
      footer={
        <>
          <button className="dialog-button primary" disabled={submitting || !selected} onClick={() => (document.getElementById('new-project-form') as HTMLFormElement | null)?.requestSubmit()}>
            {submitting ? 'Creating…' : 'Create'}
          </button>
          <button className="dialog-button" disabled={submitting} onClick={onClose}>Cancel</button>
        </>
      }
    >
      <form id="new-project-form" className="new-project-layout" onSubmit={submit}>
        <div className="template-browser">
          <div className="template-filters">
            <label className="input-with-icon">
              <Icon name="search" size={14} />
              <input autoFocus placeholder="Search templates" value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
            <select aria-label="Language" value={language} onChange={(event) => setLanguage(event.target.value)}>
              {languages.map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>
          <div className="template-list">
            {filtered.map((template) => (
              <button
                type="button"
                className={selected?.id === template.id ? 'template-item selected' : 'template-item'}
                key={template.id}
                onClick={() => setSelectedId(template.id)}
              >
                <Icon name="file" size={18} />
                <span><strong>{template.name}</strong><small>{template.language}</small></span>
              </button>
            ))}
            {filtered.length === 0 && <div className="panel-empty compact">No templates match the current filters.</div>}
          </div>
        </div>
        <div className="project-details">
          {selected && (
            <div className="selected-template-description">
              <Icon name="info" size={16} />
              <span><strong>{selected.language} — {selected.name}</strong>{selected.description}</span>
            </div>
          )}
          <label><span>Project name</span><input value={name} onChange={(event) => {
            setName(event.target.value);
            if (!solutionTouched) setSolutionName(event.target.value);
          }} /></label>
          <label><span>Solution name</span><input value={solutionTouched ? solutionName : name} onChange={(event) => {
            setSolutionTouched(true);
            setSolutionName(event.target.value);
          }} /></label>
          <label><span>Location</span><div className="location-input"><input value={location} onChange={(event) => setLocation(event.target.value)} /><button type="button" onClick={browse}>Browse…</button></div></label>
          <div className="project-option-row">
            <label><span>Framework</span><select disabled title="Framework selection — Not implemented"><option>Not implemented</option></select></label>
            <label><span>Platform</span><select disabled title="Platform selection — Not implemented"><option>Not implemented</option></select></label>
          </div>
          {error && <div className="dialog-error" role="alert">{error}</div>}
        </div>
      </form>
    </Modal>
  );
}
